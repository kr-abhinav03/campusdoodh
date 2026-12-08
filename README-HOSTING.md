# CampusDoodh — Hosting Guide (Easy Steps)

Ye CampusDoodh ka hosting wala version hai. Isi folder ko apne computer par chala bhi sakte ho aur Render par host karke public link bhi bana sakte ho, jisse sab students login karke order kar payenge.

---

## A) Apne Windows Computer Par Chalana (Local Run)

1. Pehle **Node.js LTS** install karo — https://nodejs.org se download karke Next-Next karke install kar do. (Ek baar CMD me `node -v` likh kar check kar lo, version number aana chahiye.)
2. Is **CampusDoodh-Hosting** folder ko kholo.
3. Folder ke andar khali jagah par **Shift + Right Click** → "Open in Terminal" / CMD kholo. Dhyaan do — CMD ka address isi folder par hona chahiye.
4. Pehli command chalao (sirf pehli baar chahiye):

   ```
   npm install
   ```

   Thoda time lagega, wait karo jab tak prompt wapas na aa jaye.
5. Dusri command chalao:

   ```
   npm start
   ```
6. Browser me kholo: **http://localhost:3000**
7. **Sabse pehle apni college email (@glbajajgroup.org) se Register karo** — pehla account hi **Admin (owner)** banega. Baaki students ke account tumhe Admin tab se Approve karne honge, tabhi woh order kar payenge.
8. Band karne ke liye CMD me **Ctrl + C** dabao. CMD window khula rakho jab tak site chalani hai.

Note: Local mode me data `data/db.json` file me save hota hai — koi setup nahi chahiye.

---

## B) Free MongoDB Atlas Banana (Hosting ke liye)

Local file hosting par permanent nahi rehti, isliye Render ke liye free MongoDB Atlas use karenge:

1. https://www.mongodb.com/cloud/atlas par jaakar free account banao.
2. **Free (M0) cluster** banao.
3. **Database Access** me ek user banao (username + password yaad rakhna).
4. **Network Access** me `0.0.0.0/0` allow karo (taaki Render connect kar sake).
5. Cluster par **Connect → Drivers** dabao aur waha dikhne wala **connection string** copy karo — yahi tumhara `MONGODB_URI` hai. Usme `<password>` ki jagah apna database password dalna mat bhoolna.

---

## C) Render Par Host Karna (Public Link)

1. Is folder ka code **GitHub** par upload karo (naya repo banao, e.g. `campusdoodh`, aur is folder ki saari files usme daal do). Ya Render dashboard se GitHub repo connect karo.
2. https://render.com par free account banao → **New → Web Service** → apna GitHub repo select karo.
3. Settings Render khud `render.yaml` se utha lega:
   - Build Command: `npm install`
   - Start Command: `npm start`
4. **Environment Variables** me ye do cheezein add karo:
   - `MONGODB_URI` = Atlas wala connection string (Step B wala)
   - `JWT_SECRET` = koi bhi lambi random line, e.g. kuch bhi 25-30 character ki secret line (kisi ko batana mat)
5. **Create Web Service** dabao. Kuch minutes me site live ho jayegi aur ek link milega, jaise `https://campusdoodh.onrender.com`
6. Wahi link **WhatsApp group me share kar do** — sab students usi link se Register → Login → Order karenge. Pehle tum apni college email se register karke Admin ban jana, phir students ko approve karna.

---

## D) Kuch Important Baatein

- **Google search me site turant nahi aati.** Search me naam aane me time lagta hai aur woh guarantee bhi nahi hai. Link share karna hi sahi tareeka hai — WhatsApp group me link pin kar do.
- **Render ka free plan sone (sleep) jata hai** jab kuch der koi site nahi kholta. Isliye pehli baar kholne par site 30-60 second slow khul sakti hai — ghabrana mat, refresh karne par normal chalegi.
- Order ka cutoff roz **4:00 PM** hai, uske baad order nahi lagega.
- Admin tab se prices badal sakte ho aur apna UPI QR upload kar sakte ho.
- **Dahi (Curd)** bhi products me hai — ₹10 per packet (Admin tab se price badal sakte ho).
- **Direct UPI payment:** Admin Settings me apna **UPI ID** aur **Payee Name** daal do — phir checkout par students ko GPay / PhonePe / Paytm ke direct pay button dikhenge, button dabate hi unka UPI app order ke total ke saath khul jayega. Payment screenshot upload phir bhi mandatory rahega.
