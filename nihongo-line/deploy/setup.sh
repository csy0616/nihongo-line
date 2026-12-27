#!/usr/bin/env bash
# 니혼고선을 Ubuntu 서버(GCP Compute Engine e2-medium 기준)에 올린다.
# 처음 설치할 때도, 새 버전으로 바꿀 때도 압축을 푼 폴더에서 같은 명령을 실행한다.
#
#   sudo bash deploy/setup.sh                     IP 주소로만 열기 (http)
#   sudo bash deploy/setup.sh study.example.com   도메인으로 열고 HTTPS 인증서까지 받기
set -euo pipefail

DOMAIN="${1:-}"
NODE_MAJOR=24
APP=nihongo-line
DB=nihongo_line
RUN_USER=nihongo
DIR="/opt/$APP"
SOURCE="$(cd "$(dirname "$0")/.." && pwd)"

say() { printf '\n\033[1;34m%s\033[0m\n' "$*"; }
die() { printf '\n%s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "sudo bash deploy/setup.sh 처럼 관리자 권한으로 실행하세요."
[ -f "$SOURCE/package-lock.json" ] || die "압축을 푼 폴더 안에서 실행하세요."
[ "$SOURCE" != "$DIR" ] || die "$DIR 이 아니라, 새로 압축을 푼 폴더에서 실행하세요."
[[ -z "$DOMAIN" || "$DOMAIN" =~ ^[a-z0-9.-]+\.[a-z]+$ ]] || die "도메인은 study.example.com 처럼 적으세요."

say "1/6 필요한 프로그램 설치"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq nginx mysql-server rsync curl xz-utils openssl cron ca-certificates
systemctl enable --now mysql nginx

# 메모리가 2GB보다 작은 서버(e2-micro 등)는 MySQL이 멈추지 않도록 스왑을 만든다
if [ "$(awk '/MemTotal/ {print int($2 / 1024)}' /proc/meminfo)" -lt 2000 ] && [ -z "$(swapon --noheadings)" ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

say "2/6 Node.js $NODE_MAJOR 설치"
if [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -lt "$NODE_MAJOR" ]; then
  case "$(uname -m)" in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) die "지원하지 않는 CPU예요: $(uname -m)" ;; esac
  url="https://nodejs.org/dist/latest-v$NODE_MAJOR.x"
  tmp="$(mktemp -d)"
  curl -fsSL "$url/SHASUMS256.txt" | grep "linux-$arch.tar.xz" > "$tmp/sums"
  file="$(awk '{print $2}' "$tmp/sums")"
  curl -fsSL "$url/$file" -o "$tmp/$file"
  (cd "$tmp" && sha256sum -c sums)
  tar -xJf "$tmp/$file" -C /usr/local --strip-components=1 --no-same-owner --exclude='*.md' --exclude=LICENSE
  rm -rf "$tmp"
  hash -r
fi
node -v

say "3/6 앱 복사"
id "$RUN_USER" >/dev/null 2>&1 || useradd --system --home-dir "$DIR" --shell /usr/sbin/nologin "$RUN_USER"
mkdir -p "$DIR"
# 개인 학습 자료는 다른 사람도 들어올 수 있는 서버로 보내지 않는다
rsync -a --delete --exclude=node_modules --exclude=.env --exclude='data/personal/*' "$SOURCE/" "$DIR/"
(cd "$DIR" && npm ci --omit=dev --no-audit --no-fund)

say "4/6 데이터베이스 준비"
if [ ! -f "$DIR/.env" ]; then
  password="$(openssl rand -hex 24)"
  mysql <<SQL
CREATE DATABASE IF NOT EXISTS $DB CHARACTER SET utf8mb4;
CREATE USER IF NOT EXISTS '$RUN_USER'@'localhost' IDENTIFIED BY '$password';
ALTER USER '$RUN_USER'@'localhost' IDENTIFIED BY '$password';
GRANT ALL ON $DB.* TO '$RUN_USER'@'localhost';
SQL
  (umask 077; cat > "$DIR/.env" <<ENV
PORT=3000
HOST=127.0.0.1
NODE_ENV=production
SESSION_SECRET=$(openssl rand -hex 32)
COOKIE_SECURE=false
DB_HOST=localhost
DB_PORT=3306
DB_USER=$RUN_USER
DB_PASSWORD=$password
DB_NAME=$DB
ENV
  )
fi
chown "$RUN_USER:$RUN_USER" "$DIR/.env"

# 학습 기록을 날마다 백업하고 2주치를 남긴다. 새 버전을 넣기 전에도 한 번 백업한다.
cat > "/etc/cron.daily/$APP" <<BACKUP
#!/bin/sh
set -e
umask 077
mkdir -p /var/backups/$APP
file=/var/backups/$APP/\$(date +%Y%m%d-%H%M%S).sql
mysqldump --single-transaction --default-character-set=utf8mb4 $DB > "\$file.part"
mv "\$file.part" "\$file"
gzip "\$file"
find /var/backups/$APP -name '*.sql.gz' -mtime +14 -delete
BACKUP
chmod 755 "/etc/cron.daily/$APP"
"/etc/cron.daily/$APP"
(cd "$DIR" && runuser -u "$RUN_USER" -- "$(command -v node)" scripts/setup-db.js)

say "5/6 앱과 Nginx 켜기"
sed "s#__DIR__#$DIR#g; s#__USER__#$RUN_USER#g; s#__NODE__#$(command -v node)#g" "$SOURCE/deploy/nihongo-line.service" > "/etc/systemd/system/$APP.service"
systemctl daemon-reload
systemctl enable "$APP"
systemctl restart "$APP"
site="/etc/nginx/sites-available/$APP"
# 인증서를 받은 뒤에는 certbot이 고친 설정을 그대로 둔다
if [ ! -f "$site" ] || { [ -n "$DOMAIN" ] && ! grep -q "server_name $DOMAIN;" "$site"; }; then
  sed "s#__NAME__#${DOMAIN:-_}#g" "$SOURCE/deploy/nginx.conf" > "$site"
fi
ln -sf "$site" "/etc/nginx/sites-enabled/$APP"
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

say "6/6 확인"
if [ -n "$DOMAIN" ]; then
  if ! command -v certbot >/dev/null; then snap install --classic certbot; ln -sf /snap/bin/certbot /usr/local/bin/certbot; fi
  if certbot --nginx --non-interactive --agree-tos --register-unsafely-without-email --redirect --keep-until-expiring -d "$DOMAIN"; then
    sed -i 's/^COOKIE_SECURE=.*/COOKIE_SECURE=true/' "$DIR/.env"
    systemctl restart "$APP"
  else
    echo "인증서를 받지 못했어요. 도메인의 A 레코드가 이 서버 IP를 가리키는지, 방화벽에서 80과 443이 열렸는지 보고 다시 실행하세요."
  fi
fi
for _ in $(seq 20); do
  if curl -fs -o /dev/null http://127.0.0.1:3000/; then
    if grep -q '^COOKIE_SECURE=true' "$DIR/.env"; then echo "준비됐어요: https://${DOMAIN:-내_도메인}"
    else echo "준비됐어요: http://${DOMAIN:-$(curl -fs -m 3 https://checkip.amazonaws.com || echo 서버_외부_IP)}"; fi
    exit 0
  fi
  sleep 1
done
journalctl -u "$APP" -n 30 --no-pager
die "앱이 켜지지 않았어요. 위의 기록을 확인하세요."
