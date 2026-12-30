# 학습 데이터 출처

예문, 설명, 한국어 뜻, 회화는 이 프로젝트를 위해 새로 썼습니다. 어떤 글자와 단어를 넣을지, 읽기와 훈음이 맞는지는 아래 자료로 확인했습니다.

| 파일 | 참고한 자료 | 라이선스 |
| --- | --- | --- |
| `kanji.txt` | 일본 문화청 상용한자표(2010) 글자와 음훈, [mojidata](https://github.com/mandel59/mojidata) 추출본 | 추출 코드 MIT-0 |
| `kanji.txt` 훈음 | [libhangul](https://github.com/libhangul/libhangul) `hanja.txt` | BSD 3-Clause (아래 고지) |
| `kanji-levels.txt` | [kanji-data](https://github.com/davidluzgouveia/kanji-data) (원자료 KANJIDIC, Jonathan Waller의 JLPT Resources) | MIT, 원자료 CC BY-SA |
| `kanji-frequency.txt` | [kanji-data](https://github.com/davidluzgouveia/kanji-data)에 든 KANJIDIC의 신문 빈도 | MIT, 원자료 CC BY-SA |
| `vocab.txt`의 단어와 급수 | [open-anki-jlpt-decks](https://github.com/jamsinclair/open-anki-jlpt-decks) (원자료 [tanos.co.uk](https://www.tanos.co.uk/jlpt/)) | MIT |
| `vocab.txt`의 읽기와 품사 | [JMdict](https://www.edrdg.org/jmdict/j_jmdict.html) | CC BY-SA 4.0 |
| `vocab.txt`의 `@0` 끝에 붙은 새 단어 1060개 (그중 28개는 제작자가 직접 고른 단어로, 뜻도 이 프로젝트를 위해 새로 썼음) | [@langle/ja](https://www.npmjs.com/package/@langle/ja)의 JMdict 항목과 빈도 순위로 고르고, 뜻은 이 프로젝트를 위해 새로 썼습니다 | CC BY-SA 4.0 |

이 프로젝트는 [Electronic Dictionary Research and Development Group](https://www.edrdg.org/)의 JMdict와 KANJIDIC 사전 파일을 그 단체의 [라이선스](https://www.edrdg.org/edrdg/licence.html)에 따라 사용합니다.
이 자료에서 가져온 `vocab.txt`, `kanji-levels.txt`, `kanji-frequency.txt`는 CC BY-SA 4.0으로 배포합니다.

**JLPT는 2010년부터 공식 단어, 한자, 문법 목록을 내지 않습니다.** 급수는 널리 쓰이는 분류를 따른 어림입니다.

## libhangul hanja.txt 고지

```
Copyright (c) 2005,2006 Choe Hwanjin
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice,
   this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.
3. Neither the name of the author nor the names of its contributors
   may be used to endorse or promote products derived from this software
   without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.

```
