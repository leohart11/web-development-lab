CREATE DATABASE IF NOT EXISTS tsag_zahialga
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE tsag_zahialga;

CREATE TABLE IF NOT EXISTS hospitals (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(180) NOT NULL,
    hospital_type ENUM('Улсын','Дүүргийн','Хувийн') NOT NULL,
    district VARCHAR(100) NOT NULL,
    address VARCHAR(255) NOT NULL,
    latitude DECIMAL(10,7) NULL,
    longitude DECIMAL(10,7) NULL,
    phone VARCHAR(30),
    description TEXT,
    UNIQUE KEY uq_hospital_name (name)
);

CREATE TABLE IF NOT EXISTS departments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    hospital_id INT NOT NULL,
    name VARCHAR(140) NOT NULL,
    FOREIGN KEY (hospital_id) REFERENCES hospitals(id) ON DELETE CASCADE,
    UNIQUE KEY uq_department (hospital_id, name)
);

CREATE TABLE IF NOT EXISTS doctors (
    id INT AUTO_INCREMENT PRIMARY KEY,
    hospital_id INT NOT NULL,
    department_id INT NOT NULL,
    full_name VARCHAR(160) NOT NULL,
    title VARCHAR(120),
    FOREIGN KEY (hospital_id) REFERENCES hospitals(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS schedules (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    doctor_id INT NOT NULL,
    appointment_date DATE NOT NULL,
    appointment_time TIME NOT NULL,
    is_available BOOLEAN DEFAULT TRUE,
    FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
    UNIQUE KEY uq_doctor_slot (doctor_id, appointment_date, appointment_time)
);

CREATE TABLE IF NOT EXISTS appointments (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_name VARCHAR(160) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    email VARCHAR(160),
    schedule_id BIGINT NOT NULL,
    note TEXT,
    status ENUM('Захиалсан','Цуцалсан','Дууссан') DEFAULT 'Захиалсан',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (schedule_id) REFERENCES schedules(id),
    UNIQUE KEY uq_schedule_status (schedule_id, status)
);

INSERT IGNORE INTO hospitals
(name, hospital_type, district, address, latitude, longitude, phone, description)
VALUES
('Улсын Нэгдүгээр Төв Эмнэлэг','Улсын','Сүхбаатар','1-р хороо, Энхтайвны өргөн чөлөө',NULL,NULL,'80183000','Улсын төв эмнэлэг'),
('Улсын Хоёрдугаар Төв Эмнэлэг','Улсын','Баянзүрх','3-р хороо, Энхтайвны өргөн чөлөө',NULL,NULL,'70150234','Улсын төв эмнэлэг'),
('Улсын Гуравдугаар Төв Эмнэлэг','Улсын','Баянгол','6-р хороо, Ард Аюушийн өргөн чөлөө',NULL,NULL,'77046666','Улсын төв эмнэлэг'),
('Гэмтэл Согог Судлалын Үндэсний Төв','Улсын','Баянгол','7-р хороо, Ард Аюушийн өргөн чөлөө',NULL,NULL,'70180136','Гэмтэл согогийн төрөлжсөн эмнэлэг'),
('Эх Хүүхдийн Эрүүл Мэндийн Үндэсний Төв','Улсын','Баянгол','11-р хороо, Хувьсгалчдын гудамж',NULL,NULL,'11362205','Эх хүүхдийн төрөлжсөн төв'),
('Хавдар Судлалын Үндэсний Төв','Улсын','Баянзүрх','18-р хороо, Нам Ян Жүгийн гудамж',NULL,NULL,'79974000','Хавдрын төрөлжсөн эмнэлэг'),
('Халдварт Өвчин Судлалын Үндэсний Төв','Улсын','Баянзүрх','14-р хороо, Нам Ян Жүгийн гудамж',NULL,NULL,'11458699','Халдварт өвчний төв'),
('Сүхбаатар Нэгдсэн Эмнэлэг','Дүүргийн','Сүхбаатар','11-р хороо, Цагдаагийн гудамж',NULL,NULL,'99116885','Дүүргийн эмнэлэг'),
('Баянгол Дүүргийн Эрүүл Мэндийн Төв','Дүүргийн','Баянгол','18-р хороо, Дамдинбазарын гудамж',NULL,NULL,'11361302','Дүүргийн эрүүл мэндийн төв'),
('Чингэлтэй Дүүргийн Эрүүл Мэндийн Төв','Дүүргийн','Чингэлтэй','4-р хороо, НҮБ-ын гудамж',NULL,NULL,'70117162','Дүүргийн эрүүл мэндийн төв'),
('Хан-Уул Дүүргийн Эрүүл Мэндийн Төв','Дүүргийн','Хан-Уул','20-р хороо',NULL,NULL,'77001003','Дүүргийн эрүүл мэндийн төв'),
('Сонгинохайрхан Дүүргийн Эрүүл Мэндийн Төв','Дүүргийн','Сонгинохайрхан','13-р хороо, 1-р хороолол',NULL,NULL,'79976000','Дүүргийн эрүүл мэндийн төв'),
('АШУҮИС-ийн Монгол-Японы Эмнэлэг','Улсын','Баянзүрх','12-р хороо, Ботаникийн цэцэрлэгт хүрээлэн',NULL,NULL,'77002528','Сургалт судалгааны эмнэлэг');

INSERT IGNORE INTO departments (hospital_id, name)
SELECT h.id, d.name
FROM hospitals h
CROSS JOIN (
    SELECT 'Дотор' AS name
    UNION ALL SELECT 'Мэдрэл'
    UNION ALL SELECT 'Ерөнхий үзлэг'
) d;

INSERT IGNORE INTO doctors (hospital_id, department_id, full_name, title)
SELECT
    dep.hospital_id,
    dep.id,
    CONCAT('Жишээ эмч ', n.num, ' - ', dep.name),
    CASE WHEN n.num = 1 THEN 'Ахлах эмч' ELSE 'Их эмч' END
FROM departments dep
CROSS JOIN (
    SELECT 1 AS num
    UNION ALL SELECT 2
) n;

DROP PROCEDURE IF EXISTS seed_demo_schedules;

DELIMITER //

CREATE PROCEDURE seed_demo_schedules()
BEGIN
    DECLARE done INT DEFAULT 0;
    DECLARE v_doctor_id INT;
    DECLARE v_day INT;

    DECLARE cur CURSOR FOR SELECT id FROM doctors;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = 1;

    OPEN cur;

    doctor_loop: LOOP
        FETCH cur INTO v_doctor_id;

        IF done = 1 THEN
            LEAVE doctor_loop;
        END IF;

        SET v_day = 0;

        WHILE v_day < 14 DO
            INSERT IGNORE INTO schedules
            (doctor_id, appointment_date, appointment_time, is_available)
            VALUES
            (v_doctor_id, DATE_ADD(CURDATE(), INTERVAL v_day DAY), '09:00:00', TRUE),
            (v_doctor_id, DATE_ADD(CURDATE(), INTERVAL v_day DAY), '10:00:00', TRUE),
            (v_doctor_id, DATE_ADD(CURDATE(), INTERVAL v_day DAY), '11:00:00', TRUE),
            (v_doctor_id, DATE_ADD(CURDATE(), INTERVAL v_day DAY), '13:00:00', TRUE),
            (v_doctor_id, DATE_ADD(CURDATE(), INTERVAL v_day DAY), '14:00:00', TRUE),
            (v_doctor_id, DATE_ADD(CURDATE(), INTERVAL v_day DAY), '15:00:00', TRUE);

            SET v_day = v_day + 1;
        END WHILE;
    END LOOP;

    CLOSE cur;
END//

DELIMITER ;

CALL seed_demo_schedules();

DROP PROCEDURE seed_demo_schedules;

SELECT 'hospitals' AS table_name, COUNT(*) AS total FROM hospitals
UNION ALL
SELECT 'departments', COUNT(*) FROM departments
UNION ALL
SELECT 'doctors', COUNT(*) FROM doctors
UNION ALL
SELECT 'schedules', COUNT(*) FROM schedules
UNION ALL
SELECT 'appointments', COUNT(*) FROM appointments;