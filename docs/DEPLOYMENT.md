# Docker deployment

## Prasyarat

- Docker Engine/Desktop dengan Compose v2.
- Secret deployment disimpan di `.env`; berkas ini tidak boleh dicommit.

## Deployment bersih

```sh
docker compose up -d --build
docker compose ps
```

Urutan bootstrap:

1. PostgreSQL sehat.
2. API menerapkan migration schema dan sehat.
3. Migrator mengimpor snapshot D1/SQLite bila PostgreSQL kosong.
4. Seed admin memastikan akun bootstrap.
5. Frontend dinyalakan.

Deployment berulang tidak mengimpor ulang karena migrator melewati database yang sudah berisi users.

## Akses lokal

- Frontend: `http://localhost:3000`
- API internal Compose: `api:8080`
- PostgreSQL host loopback: `${DB_PORT:-55432}`

Database dan API tidak dipublikasikan sebagai layanan publik dalam Compose default.

## Produksi

Gunakan reverse proxy TLS di depan port frontend. Ubah `CORS_ALLOWED_ORIGINS` dan cookie domain/secure behavior sesuai origin HTTPS publik. Jangan mengekspose PostgreSQL atau API mentah ke internet.
