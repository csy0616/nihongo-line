# 서버에 올려서 쓰기

GCP Compute Engine의 Ubuntu 24.04 서버를 기준으로 적었습니다. 명령 하나가 Node.js, MySQL, Nginx 설치부터 데이터 넣기, 자동 실행, 매일 백업까지 합니다.

## 1. 서버 만들기

[Compute Engine](https://console.cloud.google.com/compute/instances)에서 인스턴스를 만듭니다.

| 항목 | 값 |
| --- | --- |
| 머신 유형 | `e2-medium` (메모리 4GB) |
| 부팅 디스크 | Ubuntu 24.04 LTS, 20GB |
| 방화벽 | HTTP 트래픽 허용, HTTPS 트래픽 허용 모두 체크 |

켜 두는 동안 요금이 나옵니다. 만들기 전에 화면 오른쪽의 월 예상 비용을 확인하세요.
[VPC 네트워크 > IP 주소](https://console.cloud.google.com/networking/addresses/list)에서 외부 IP를 고정으로 바꿔 두면 서버를 껐다 켜도 주소가 그대로입니다.

3306(MySQL)과 3000(앱) 포트는 열지 마세요. 스크립트는 두 포트를 서버 안에서만 쓰게 합니다.

## 2. 파일 올리고 설치하기

인스턴스 목록에서 **SSH**를 누르고, 열린 창의 **파일 업로드**로 `nihongo-line.zip`을 올립니다. 그다음 같은 창에 붙여 넣습니다.

```bash
sudo apt-get update && sudo apt-get install -y unzip
rm -rf nihongo-line && unzip -q nihongo-line.zip
sudo bash nihongo-line/deploy/setup.sh
```

마지막에 나오는 `http://서버_IP` 주소를 열면 됩니다.

## 3. 도메인과 HTTPS 붙이기

주소만으로도 쓸 수 있지만 로그인 비밀번호가 암호화되지 않은 채 오갑니다. **HTTPS를 붙이기 전에는 다른 곳에서 쓰는 비밀번호로 가입하지 마세요.**

1. 도메인의 DNS 설정에서 A 레코드가 서버 IP를 가리키게 합니다.
2. 도메인을 붙여 다시 실행합니다. 인증서는 Let's Encrypt에서 받고 저절로 갱신됩니다.

```bash
sudo bash nihongo-line/deploy/setup.sh study.example.com
```

## 새 버전으로 바꾸기

새 zip을 올리고 2번(도메인이 있으면 3번)의 명령을 그대로 다시 실행합니다. 설정과 학습 기록은 그대로 남고, 바꾸기 전에 저절로 백업합니다.

## 문제가 생겼을 때

| 하고 싶은 일 | 명령 |
| --- | --- |
| 앱 상태 보기 | `sudo systemctl status nihongo-line` |
| 오류 기록 보기 | `sudo journalctl -u nihongo-line -n 100` |
| 다시 켜기 | `sudo systemctl restart nihongo-line` |
| 지금 백업하기 | `sudo /etc/cron.daily/nihongo-line` |

백업은 `/var/backups/nihongo-line`에 2주치가 쌓입니다. 되돌릴 때는 파일 이름을 골라 넣습니다.

```bash
sudo systemctl stop nihongo-line
sudo zcat /var/backups/nihongo-line/고른_파일.sql.gz | sudo mysql nihongo_line
sudo systemctl start nihongo-line
```

백업이 서버 안에만 있으면 서버를 지울 때 함께 사라집니다. 가끔 SSH 창의 **파일 다운로드**로 내려받아 두세요.
`/var/backups`의 파일은 관리자만 읽을 수 있어서, 먼저 `sudo cp /var/backups/nihongo-line/고른_파일.sql.gz ~/ && sudo chown $USER ~/고른_파일.sql.gz`로 옮깁니다.

## 알아 둘 점

- 주소를 아는 사람은 누구나 가입하거나 손님으로 들어올 수 있습니다. 기록은 사람마다 따로 저장됩니다.
- 노래 가사를 처음 분석할 때 일본어 사전을 읽느라 몇 초 걸리고, 그 뒤로 앱이 메모리를 약 400MB 씁니다. `e2-medium`이면 넉넉합니다.
- `data/personal`의 개인 자료는 서버로 복사하지 않습니다.
