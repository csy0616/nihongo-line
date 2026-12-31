# 니혼고선 휴대폰·태블릿판

니혼고선(Node.js, Express, EJS, MySQL)을 서버 없이 기기 안에서 돌게 만든 버전이에요. 아이폰, 아이패드, 안드로이드 폰과 태블릿에서 홈 화면에 설치해 써요. 처음에 아이폰용으로 만들어서 폴더 이름은 `nihongo-iphone`이에요. 원래 앱의 라우트, 서비스, 화면, 자료를 그대로 읽어 한 벌의 정적 파일로 만듭니다.

| 원래 앱 | 휴대폰·태블릿판 |
| --- | --- |
| MySQL | SQLite(sql.js, WebAssembly). `src/db.js`가 MySQL 문장을 바꿔 줌 |
| Express 서버 | 브라우저 안의 작은 라우터(`src/express.js`, `src/server.js`) |
| EJS 렌더링 | 미리 컴파일한 EJS |
| 로그인, 서버 저장 | 기기 안의 IndexedDB와 백업 파일(`src/store.js`) |
| 서버의 가사 분석 | Web Worker에서 도는 kuromoji(`src/tokenizer.js`) |
| 없음 | 오프라인 실행과 업데이트(`src/sw.js`) |

## 만들기

`nihongo-line`과 이 폴더를 나란히 두고 실행합니다.

    cd nihongo-line && npm install
    cd ../nihongo-iphone && npm install
    npm run build

`site/` 폴더가 만들어집니다. `npx http-server site -p 8080`으로 열어 볼 수 있어요.

## 올리기

`develop`에 합치면 `.github/workflows/pages.yml`이 자동으로 만들어 GitHub Pages에 올립니다. 처음 한 번만 저장소의 **Settings > Pages > Source**를 **GitHub Actions**로 바꿔 두세요. 주소는 하나이고 모든 기기가 같이 씁니다.

## 기기마다 다른 점

| | 아이폰, 아이패드 | 안드로이드 |
| --- | --- | --- |
| 설치 | Safari의 공유 버튼 > 홈 화면에 추가 | Chrome 메뉴 > 홈 화면에 추가, 또는 앱의 "앱으로 설치하기" |
| 말하기 연습 | 일본어 키보드의 마이크 | "마이크로 말하기" 단추 |
| 백업 파일 | 공유 창에서 저장 | 다운로드 폴더에 저장 |

기록은 기기마다 따로 저장됩니다. 옮길 때는 **백업과 설정**에서 백업을 만들어 다른 기기에서 불러옵니다.

## 눌러 보는 테스트

Playwright(Chromium)가 필요합니다.

    node test/run.js <playwright 폴더> walk1,quiz1,song
    node test/run.js <playwright 폴더> devices
    node test/run.js <playwright 폴더> offline
    node test/update.js <playwright 폴더>

`devices`는 안드로이드 폰과 태블릿, 아이패드 크기의 화면을 엽니다. 실제 기기의 Safari나 Chrome을 대신하지는 않습니다. `offline`은 서버를 끄는 테스트라 따로 실행합니다. 다른 사람의 저작물은 `src/licenses.txt`에 적었습니다.
