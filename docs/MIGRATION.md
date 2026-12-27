# Migrasi database

Sumber migration full-stack adalah `data/migration-source/ncr-d1.sqlite`. Berkas ini dibaca secara read-only oleh Compose.

Container `migrate` menjalankan importer read-only ke PostgreSQL dan:

- membuat 3.615 baris sumber untuk seluruh tabel yang didukung;
- menolak append ke tabel PostgreSQL yang belum kosong;
- melewati impor jika users sudah ada saat deployment berulang;
- mempertahankan tabel, JSON, dan BLOB melalui transaksi.

Setelah impor, container `seed-admin` menetapkan akun bootstrap dari environment dan PBKDF2-SHA256 100.000 iterasi.

## Verifikasi row

```sh
docker exec ncr-db-1 psql -U gusti_app -d gusti -c \
  "select (select count(*) from users) users,(select count(*) from projects) projects,(select count(*) from punch) punch,(select count(*) from mm_item) mm_item,(select count(*) from ncrh) ncrh,(select count(*) from dnp) dnp;"
```

Baseline lokal terverifikasi: users 5, projects 2, punch 206, mm_item 1.920, ncrh 14, dnp 212.
