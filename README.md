# 니혼고선

게임처럼 배우는 일본어 학습 웹 앱입니다. 한자, 문법, 단어, JLPT 모의시험, 노래 따라 부르기를 담았습니다.
자세한 기능 설명은 [nihongo-line/README.md](nihongo-line/README.md)에 있습니다.

## 기술 스택

Node.js, Express, EJS, Bootstrap 5, Vanilla JS, MySQL

## 폴더 구조

```
.github/          Issue, Pull Request 양식
nihongo-line/     웹 앱 (서버 + MySQL)
  data/           학습 데이터
  db/             테이블 정의
  deploy/         서버 설치 스크립트
  public/         CSS, JS, 그림
  scripts/        DB 준비, 데이터 만들기
  src/            app.js, config, routes, services, repositories, middleware, shared
  test/           테스트
  views/          EJS 화면
nihongo-iphone/   서버 없이 아이폰에서 도는 판 (nihongo-line의 코드로 빌드)
```

## 실행 방법

MySQL 설정과 `.env` 작성은 [nihongo-line/README.md](nihongo-line/README.md)를 따라 주세요.

```bash
cd nihongo-line
npm install
npm run db:setup
npm run dev
```

브라우저에서 http://localhost:3000 에 접속합니다.
아이폰판 만들기는 [nihongo-iphone/README.md](nihongo-iphone/README.md)를 보세요.

## 브랜치 규칙

| 브랜치 | 용도 |
| --- | --- |
| `main` | 최종 제출, 배포용. 직접 작업하거나 push하지 않기 |
| `develop` | 개발한 내용을 모으는 곳 |
| `feature/기능명` | 새 기능 |
| `fix/수정명` | 버그 수정 |
| `docs/문서명` | 문서만 수정 |
| `chore/작업명` | 설정, 폴더 정리, 패키지 설치 |

## 커밋 메시지 규칙

`타입: 작업 내용` 형식으로 씁니다.

| 타입 | 뜻 |
| --- | --- |
| feat | 새로운 기능 추가 |
| fix | 버그 수정 |
| docs | 문서 수정 |
| style | CSS, 화면 스타일 수정 |
| refactor | 코드 구조 개선 |
| chore | 설정, 패키지, 폴더 정리 |
| db | DB 관련 작업 |

## Issue와 PR 규칙

- 기능 개발 전에 Issue를 먼저 만듭니다. 제목 예: `[FE] 로그인 페이지 UI 구현`, `[BE] 로그인 라우터 구현`, `[DB] USER 테이블 schema 작성`
- PR은 작업 브랜치에서 `develop`으로 보냅니다. `main`으로 바로 보내지 않습니다.
- PR에는 작업 내용, 수정 파일, 테스트 내용, 참고 사항, 관련 Issue를 적습니다.

## 작업 순서

```bash
git checkout develop
git pull origin develop
git checkout -b feature/기능명
# 코드 작성
git status
git add 파일이름
git commit -m "feat: 작업 내용"
git push origin feature/기능명
```

그다음 GitHub에서 `feature/기능명` → `develop` PR을 만듭니다.

## 주의사항

- `main`에 직접 push하지 않기
- 작업 전에 `develop`에서 pull 받기
- `node_modules`, `.env` 올리지 않기
- DB 구조를 바꾸면 `db/schema.sql`도 함께 커밋하기
