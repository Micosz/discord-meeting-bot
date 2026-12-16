#!/bin/bash
# ดับเบิลคลิกใน Finder เพื่อเปิด (ครั้งแรกอาจต้องคลิกขวา > Open)
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "ไม่พบ Node.js - ติดตั้งจาก https://nodejs.org ก่อน"
  read -r -p "กด Enter เพื่อปิด"
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "กำลังติดตั้งครั้งแรก..."
  npm install --omit=dev || { read -r -p "ติดตั้งไม่สำเร็จ กด Enter เพื่อปิด"; exit 1; }
fi
[ -f .env ] || cp .env.example .env
echo "ปิดหน้าต่างนี้ = ปิดบอท (เครื่องจะไม่หลับระหว่างที่บอทเปิดอยู่)"
# caffeinate กัน Mac หลับระหว่างประชุม
caffeinate -i node src/index.js
read -r -p "บอทปิดแล้ว กด Enter เพื่อปิดหน้าต่าง"
