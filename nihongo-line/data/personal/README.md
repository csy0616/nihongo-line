# 개인 학습 자료 폴더

이 폴더의 JSON 파일은 `npm run db:seed:personal`로 내 컴퓨터의 DB에만 들어갑니다.
`.gitignore`에 등록되어 있어 커밋되지 않습니다. 공개 서버의 DB에는 넣지 마세요.

형식 (파일 이름은 자유, 확장자는 `.json`):

```json
[
  { "type": "word", "front": "海岸", "reading": "かいがん", "meaning": "해안" },
  { "type": "kanji", "front": "港", "meaning": "항구 항", "on": "こう", "kun": "みなと",
    "ex": { "word": "港", "reading": "みなと", "meaning": "항구" }, "group": "3학년" }
]
```
