# vendor/21st: source ต้นฉบับสำหรับอ้างอิง (ยังไม่ได้ใช้ใน build)

ดึงเมื่อ 2026-12-09 ผ่าน Codespace เพราะ sandbox ของ Claude Code เข้า 21st.dev ไม่ได้
ไฟล์ในโฟลเดอร์นี้เป็นโค้ดต้นฉบับตามที่ registry ส่งมา ห้าม import ตรงจาก app ให้คัดลอกไปปรับไว้ที่ apps/web/src/components

| Component | หน้า 21st.dev | ต้นทางที่ดึง | หมายเหตุ |
|---|---|---|---|
| Data Grid Table | https://mcp.21st.dev/@sean0205/components/data-grid-table | https://reui.io/r/data-grid.json (+ data-grid-table, data-grid-i18n) | ReUI รุ่นปัจจุบัน: TanStack Table v9 API + @base-ui/react + @dnd-kit/* |
| Filter Toolbar | https://docs.21st.dev/@kuratlielia/components/filter-toolbar | https://raw.githubusercontent.com/kuratlielia/arc-library/main/public/r/filter-toolbar.json | ใช้ motion + CSS Module + arc-motion-tokens |
| Badge | https://dev.21st.dev/@jdavisson87/components/badge | ดึงไม่ได้ (21st.dev ตอบ 403, ต้องมีบัญชี) | แทนด้วย ReUI badge: https://reui.io/r/badge.json (@base-ui/react + cva) |

raw/ เก็บ registry JSON เดิมทั้งไฟล์ (มี dependencies / registryDependencies)

## ข้อควรรู้ก่อนนำไปใช้
- ระบบใช้ @tanstack/react-table v8 + Radix ส่วน ReUI ใช้ v9 + Base UI: ห้ามมีสองเวอร์ชัน/สองชุด primitive พร้อมกัน
- ReUI import '@/app/(create)/components/icon-placeholder' ซึ่งเป็นของเว็บ ReUI เอง ต้องแทนด้วย lucide-react
- Filter Toolbar ห้ามติดตั้ง motion (ข้อกำหนด: ไม่มี animation) ให้ทำแบบ static และแปลง CSS Module เป็น Tailwind
- License: 21st.dev ระบุ MIT ทั้ง 3 ตัว; ต้องตรวจหน้า License ของ ReUI และ repo kuratlielia/arc-library อีกครั้งก่อนใช้จริง
