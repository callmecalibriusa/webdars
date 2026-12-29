# WebDars

## 0. Tayyorlash (Termux, F-Droid'dan)
webdars-telefon.zip Downloads papkasida bo'lsin.
```
pkg update && pkg upgrade
pkg install nodejs-lts git gh unzip
termux-setup-storage
unzip ~/storage/downloads/webdars-telefon.zip -d ~
cd ~/webdars
git config --global user.name "Ismingiz"
git config --global user.email "email@example.com"
gh auth login
git init -b main && git add . && git commit -m "WebDars"
gh repo create webdars --public --source=. --push
```
Repo ochiq (public) bo'ladi: bepul GitHub Pages shuni talab qiladi.

## 1. Ilova, login'siz (GitHub Pages)
1. github.com'da repo → Settings → Pages.
2. Source: "Deploy from a branch", Branch: main, papka: /docs → Save.
3. Bir necha daqiqadan so'ng Chrome'da https://LOGIN.github.io/webdars/ ni oching.
4. ⋮ → "Ilovani o'rnatish" yoki "Bosh ekranga qo'shish".
Progress shu telefonda saqlanadi.

## 2. Login bilan, internetda (Render)
render.com'ga GitHub orqali kiring → New → Blueprint → webdars.
Diqqat: bepul tarifda 15 daqiqa so'rov bo'lmasa server uxlaydi va
ma'lumotlar bazasi (akkauntlar, progress) O'CHIB KETADI. Bu sinov uchun.
Doimiy saqlash uchun pullik disk yoki tashqi baza kerak.

## 3. Faqat o'z telefonimda (Termux)
```
cd ~/webdars
npm install
npm run setup
npm test
npm start
```
Chrome'da http://localhost:3000 ni oching. Termux yopilmasin.
