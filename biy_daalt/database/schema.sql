
CREATE DATABASE IF NOT EXISTS tsag_zahialga
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE tsag_zahialga;

SET NAMES utf8mb4;

-- 1. HOSPITALS
CREATE TABLE hospitals (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(180) NOT NULL,
    hospital_type VARCHAR(30) NOT NULL,
    district VARCHAR(100) NOT NULL,
    address VARCHAR(255),
    latitude DECIMAL(10,7),
    longitude DECIMAL(10,7),
    phone VARCHAR(50),
    description TEXT,
    UNIQUE KEY uq_hospital_name (name)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 2. DEPARTMENTS
CREATE TABLE departments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    hospital_id INT NOT NULL,
    name VARCHAR(150) NOT NULL,

    UNIQUE KEY uq_department (hospital_id, name),

    CONSTRAINT fk_department_hospital
    FOREIGN KEY (hospital_id)
    REFERENCES hospitals(id)
    ON DELETE CASCADE
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 3. DOCTORS
CREATE TABLE doctors (
    id INT AUTO_INCREMENT PRIMARY KEY,
    hospital_id INT NOT NULL,
    department_id INT NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    title VARCHAR(100),

    CONSTRAINT fk_doctor_hospital
    FOREIGN KEY (hospital_id)
    REFERENCES hospitals(id)
    ON DELETE CASCADE,

    CONSTRAINT fk_doctor_department
    FOREIGN KEY (department_id)
    REFERENCES departments(id)
    ON DELETE CASCADE,

    INDEX idx_doctor_department (department_id)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 4. SCHEDULES
CREATE TABLE schedules (
    id INT AUTO_INCREMENT PRIMARY KEY,
    doctor_id INT NOT NULL,
    appointment_date DATE NOT NULL,
    appointment_time TIME NOT NULL,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,

    UNIQUE KEY uq_doctor_slot
    (doctor_id, appointment_date, appointment_time),

    CONSTRAINT fk_schedule_doctor
    FOREIGN KEY (doctor_id)
    REFERENCES doctors(id)
    ON DELETE CASCADE
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 5. APPOINTMENTS
CREATE TABLE appointments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    patient_name VARCHAR(150) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    email VARCHAR(150),
    schedule_id INT NOT NULL,
    note TEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'Booked',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_appointment_schedule
    FOREIGN KEY (schedule_id)
    REFERENCES schedules(id),

    INDEX idx_appointment_phone (phone),
    INDEX idx_appointment_schedule (schedule_id)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- CHECK TABLES
SHOW TABLES;
