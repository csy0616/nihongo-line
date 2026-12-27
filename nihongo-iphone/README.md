# 니혼고선 아이폰판

니혼고선(Node.js, Express, EJS, MySQL)을 서버 없이 아이폰 안에서 돌게 만든 버전이에요. 원래 앱의 라우트, 서비스, 화면, 자료를 그대로 읽어 한 벌의 정적 파일로 만듭니다.

| 원래 앱 | 아이폰판 |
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

`site/` 폴더가 만들어지고, 그 안의 파일을 GitHub Pages에 올리면 됩니다.

## 눌러 보는 테스트

Playwright(Chromium)가 필요합니다.

    node test/run.js <playwright 폴더> walk1,quiz1,song
    node test/run.js <playwright 폴더> offline
    node test/update.js <playwright 폴더>

`offline`은 서버를 끄는 테스트라 따로 실행합니다. 다른 사람의 저작물은 `src/licenses.txt`에 적었습니다.
