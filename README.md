# NCR Full-Stack

Deployment Docker untuk aplikasi monitoring NCR, CRS, Punchlist, rapat, dan DNP.

## Jalankan

Salin `.env.example` ke `.env`, set secret, lalu:

```sh
docker compose up -d --build
```

Aplikasi: `http://localhost:3000`

Database migrasi/source aplikasi full-stack berada di `data/migration-source/ncr-d1.sqlite`; aset Punchlist statis berada di `assets/punchlist-foto/`.

Dokumentasi operasional: [docs/](/C:/Users/admin.helpdeskuip/Downloads/NCR/NCR/docs).
