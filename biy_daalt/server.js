require('dotenv').config();
const express=require('express'), mysql=require('mysql2/promise'), path=require('path');
const app=express();
const db=mysql.createPool({host:process.env.DB_HOST||'localhost',user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||'',database:process.env.DB_NAME||'tsag_zahialga',waitForConnections:true,connectionLimit:10,dateStrings:true});
app.use(express.json()); app.use(express.static(path.join(__dirname,'public')));
const okId=x=>Number.isInteger(Number(x))&&Number(x)>0;

app.get('/api/districts',async(req,res)=>{try{const [r]=await db.query('SELECT DISTINCT district FROM hospitals ORDER BY district');res.json(r.map(x=>x.district));}catch{res.status(500).json({error:'Дүүрэг уншихад алдаа гарлаа'});}});
app.get('/api/hospitals',async(req,res)=>{try{
 const {q='',type='',district='',lat,lng}=req.query,p=[];let w=' WHERE 1=1 ';
 if(q.trim()){w+=' AND (h.name LIKE ? OR h.address LIKE ? OR h.district LIKE ?)';p.push('%'+q.trim()+'%','%'+q.trim()+'%','%'+q.trim()+'%');}
 if(type){w+=' AND h.hospital_type=?';p.push(type);} if(district){w+=' AND h.district=?';p.push(district);}
 let dist='',order=' ORDER BY h.name';
 if(lat!==undefined&&lng!==undefined&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lng))){
  dist=',(6371*ACOS(LEAST(1,GREATEST(-1,COS(RADIANS(?))*COS(RADIANS(h.latitude))*COS(RADIANS(h.longitude)-RADIANS(?))+SIN(RADIANS(?))*SIN(RADIANS(h.latitude)))))) distance_km';
  p.push(Number(lat),Number(lng),Number(lat));order=' ORDER BY distance_km';
 }
 const [r]=await db.query(`SELECT h.*,COUNT(DISTINCT d.id) doctor_count,GROUP_CONCAT(DISTINCT dep.name SEPARATOR ', ') departments ${dist} FROM hospitals h LEFT JOIN doctors d ON d.hospital_id=h.id LEFT JOIN departments dep ON dep.hospital_id=h.id ${w} GROUP BY h.id ${order}`,p);res.json(r);
 }catch(e){console.error(e);res.status(500).json({error:'Эмнэлэг хайхад алдаа гарлаа'});}});
app.get('/api/hospitals/:id/departments',async(req,res)=>{if(!okId(req.params.id))return res.status(400).json({error:'ID буруу'});try{const [r]=await db.query('SELECT id,name FROM departments WHERE hospital_id=? ORDER BY name',[req.params.id]);res.json(r);}catch{res.status(500).json({error:'Тасаг уншихад алдаа гарлаа'});}});
app.get('/api/departments/:id/doctors',async(req,res)=>{if(!okId(req.params.id))return res.status(400).json({error:'ID буруу'});try{const [r]=await db.query('SELECT id,full_name,title FROM doctors WHERE department_id=? ORDER BY full_name',[req.params.id]);res.json(r);}catch{res.status(500).json({error:'Эмч уншихад алдаа гарлаа'});}});
app.get('/api/doctors/:id/slots',async(req,res)=>{if(!okId(req.params.id))return res.status(400).json({error:'ID буруу'});try{const [r]=await db.query(`SELECT s.id,DATE_FORMAT(s.appointment_date,'%Y-%m-%d') appointment_date,TIME_FORMAT(s.appointment_time,'%H:%i') appointment_time FROM schedules s WHERE s.doctor_id=? AND s.appointment_date>=CURDATE() AND s.is_available=1 AND NOT EXISTS(SELECT 1 FROM appointments a WHERE a.schedule_id=s.id AND a.status='Захиалсан') ORDER BY s.appointment_date,s.appointment_time`,[req.params.id]);res.json(r);}catch{res.status(500).json({error:'Цаг уншихад алдаа гарлаа'});}});
app.post('/api/appointments',async(req,res)=>{
 const {patient_name,phone,email,doctor_id,schedule_id,note}=req.body;
 if(!patient_name?.trim()||!phone?.trim()||!okId(doctor_id)||!okId(schedule_id))return res.status(400).json({error:'Нэр, утас, эмч, цаг шаардлагатай'});
 if(!/^[0-9+()\-\s]{6,30}$/.test(phone.trim()))return res.status(400).json({error:'Утасны дугаараа шалгана уу'});
 const c=await db.getConnection();try{await c.beginTransaction();
  const [s]=await c.query('SELECT id FROM schedules WHERE id=? AND doctor_id=? AND is_available=1 AND appointment_date>=CURDATE() FOR UPDATE',[schedule_id,doctor_id]);
  if(!s.length){await c.rollback();return res.status(409).json({error:'Сонгосон цаг боломжгүй байна'});}
  const [r]=await c.query("INSERT INTO appointments(patient_name,phone,email,schedule_id,note) VALUES(?,?,?,?,?)",[patient_name.trim(),phone.trim(),email||null,schedule_id,note||null]);
  await c.commit();res.status(201).json({message:'Цаг амжилттай захиалагдлаа',id:r.insertId});
 }catch(e){await c.rollback();if(e.code==='ER_DUP_ENTRY')return res.status(409).json({error:'Энэ цагийг аль хэдийн захиалсан байна'});console.error(e);res.status(500).json({error:'Захиалга хадгалахад алдаа гарлаа'});}finally{c.release();}
});
app.get('/api/appointments',async(req,res)=>{const phone=String(req.query.phone||'').trim();if(!phone)return res.status(400).json({error:'Утас оруулна уу'});try{const [r]=await db.query(`SELECT a.id,a.patient_name,a.phone,a.status,DATE_FORMAT(s.appointment_date,'%Y-%m-%d') appointment_date,TIME_FORMAT(s.appointment_time,'%H:%i') appointment_time,d.full_name doctor,h.name hospital,dep.name department FROM appointments a JOIN schedules s ON s.id=a.schedule_id JOIN doctors d ON d.id=s.doctor_id JOIN departments dep ON dep.id=d.department_id JOIN hospitals h ON h.id=d.hospital_id WHERE a.phone=? ORDER BY s.appointment_date DESC`,[phone]);res.json(r);}catch{res.status(500).json({error:'Захиалгын түүх авахад алдаа гарлаа'});}});
app.patch('/api/appointments/:id/cancel',async(req,res)=>{try{const [r]=await db.query("UPDATE appointments SET status='Цуцалсан' WHERE id=? AND phone=? AND status='Захиалсан'",[req.params.id,String(req.body.phone||'')]);if(!r.affectedRows)return res.status(404).json({error:'Идэвхтэй захиалга олдсонгүй'});res.json({message:'Захиалга цуцлагдлаа'});}catch{res.status(500).json({error:'Цуцлахад алдаа гарлаа'});}});
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.listen(process.env.PORT||3000,()=>console.log('Цаг захиалга: http://localhost:'+(process.env.PORT||3000)));
