#!/usr/bin/env bash
# Installe ou actualise la sauvegarde quotidienne (idempotent), puis en lance une.
# Usage sur le VPS : sudo bash install-backup.sh
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
BACKUP_DIR=/var/backups/haythi

mkdir -p /var/backups
install -d -o www-data -g www-data -m 700 "$BACKUP_DIR"

for unit in haythi-backup.service haythi-backup.timer haythi-backup-trigger.service haythi-backup-trigger.path; do
  # Les sources peuvent venir d'un poste Windows (CRLF).
  tr -d '\r' < "$SRC/$unit" > "/etc/systemd/system/$unit"
  chmod 644 "/etc/systemd/system/$unit"
done

systemctl daemon-reload
systemctl enable haythi-backup.timer
systemctl restart haythi-backup.timer
# Sauvegarde manuelle depuis le back-office : seule l'unité .path est activée.
# Un déclencheur resté en attente (déposé pendant le déploiement) est supprimé avant.
rm -f /opt/haythi-api/data/backup-trigger
systemctl enable haythi-backup-trigger.path
systemctl restart haythi-backup-trigger.path

if systemctl start haythi-backup.service; then
  echo "  sauvegarde OK"
else
  echo "ATTENTION: la sauvegarde a échoué (le déploiement continue)" >&2
fi
journalctl -u haythi-backup -n 8 --no-pager || true
systemctl list-timers haythi-backup.timer --no-pager || true
