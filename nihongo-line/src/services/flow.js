/* 퀴즈가 끝난 다음에 이어서 할 것을 정한다. 목록으로 돌아가지 않고 계속 배울 수 있게 한다. */
const dojo = require('./dojo');
const lessons = require('./lessons');
const courses = require('./courses');
const songflow = require('./songflow');
const jlpt = require('./jlpt');
const { stepOf } = require('./kanjibook');

const quizOf = (source) => `/quiz?mode=set&source=${source}`;

/** @returns {Promise<{ href: string, label: string, note: string } | null>} 이어서 할 것이 없으면 null */
async function after(user, { mode, day, segment, passed, exam }) {
  if (exam) return { href: quizOf(`jlpt:${exam.level}:${exam.weakest}`), label: `${jlpt.SECTIONS[exam.weakest].name} 연습하기`, note: '이번에 가장 약했던 영역이에요' };
  if (mode === 'lesson') {
    const { days } = await lessons.journey(user);
    const here = days[day - 1];
    const at = here.segments.findIndex((s) => s.name === segment);
    const rest = [...here.segments.slice(at + 1), ...here.segments.slice(0, at)].find((s) => !s.cleared && !s.known);
    if (rest) return { href: `/learn/${day}/${rest.name}`, label: '계속하기', note: `다음은 ${rest.label}` };
    const next = days.slice(day).find((d) => !d.cleared);
    const first = next?.segments.find((s) => !s.cleared && !s.known);
    return first ? { href: `/learn/${next.day}/${first.name}`, label: '다음 역으로', note: `${next.day}번 역 ${next.theme}` } : null;
  }
  if (mode !== 'set') return null;
  const [kind, name = ''] = segment.split(/:(.*)/);
  if (kind === 'path' || kind === 'dojo') {
    const no = Number(name.split(':')[0]);
    if (kind === 'dojo' && passed === false) return { href: quizOf(segment), label: '다시 도전하기', note: '틀린 문제를 떠올리며 한 번 더' };
    const next = dojo.nextOnPath(no, await dojo.passed(user.id));
    return next && { href: next.href, label: '계속하기', note: `다음은 ${next.step.name} ${next.name}` };
  }
  if (kind === 'char') {
    const step = dojo.stepWith(name);
    const i = step.chars.indexOf(name);
    const c = step.chars[i + 1] || stepOf(step.no + 1)?.chars[0];
    return c ? { href: `/kanji/${encodeURIComponent(c)}`, label: '다음 한자로', note: c } : null;
  }
  if (kind === 'hot') {
    const level = Number(name[1]);
    const next = dojo.nextHot(level, await dojo.passed(user.id));
    if (name.endsWith(':test')) return { href: quizOf(segment), label: '스무 문제 더 풀기', note: '새 문제로 이어져요' };
    return next ? { href: quizOf(`hot:n${level}:${next}`), label: '계속하기', note: `다음은 N${level} 시험 한자 ${next}묶음` } : { href: quizOf(`hot:n${level}:test`), label: '시험처럼 풀어 보기', note: `N${level} 시험 한자를 모두 배웠어요` };
  }
  if (kind === 'drill') {
    const [where, drill] = name.split(':');
    const names = Object.keys(dojo.DRILLS).filter((d) => d !== 'listen');
    const d = names[(names.indexOf(drill) + 1) % names.length];
    return { href: quizOf(`drill:${where}:${d}`), label: '계속하기', note: `다음은 ${dojo.DRILLS[d].name}` };
  }
  if (kind === 'topic') { const { next } = await courses.topic(name); return next && { href: `/grammar/${next.slug}/learn`, label: '계속하기', note: `다음은 ${next.no}과 ${next.title.replace(/^N\d /, '')}` }; }
  if (kind === 'song' || kind === 'mysong') return songflow.after(user, `${kind}:${name.split(':')[0]}`, await lessons.clearsOf(user.id));
  if (kind === 'pack') { const p = await courses.pack(name); return p.last ? null : { href: `/words/${p.level}-${p.no + 1}`, label: '계속하기', note: `다음은 ${p.no + 1}묶음` }; }
  if (kind === 'phrase') { const { next } = await courses.phrases(name); return next && { href: `/talk/phrases/${next.slug}/learn`, label: '계속하기', note: `다음은 ${next.title}` }; }
  if (['spartan', 'kun', 'on', 'reading'].includes(kind)) return { href: quizOf(segment), label: '서너 분 더 하기', note: '새 문제로 이어져요' };
  if (kind === 'jlpt') {
    const [level, section] = name.split(':');
    const names = Object.keys(jlpt.SECTIONS);
    const next = names[names.indexOf(section) + 1];
    return next ? { href: quizOf(`jlpt:${level}:${next}`), label: '계속하기', note: `다음은 N${level} ${jlpt.SECTIONS[next].name}` } : { href: `/jlpt?level=${level}`, label: '모의시험 보러 가기', note: '네 영역을 모두 연습했어요' };
  }
  if (kind === 'notes') return { href: '/notes', label: '복습 노트로', note: '두 번 이어서 맞힌 문제는 오답에서 빠져요' };
  return null;
}

module.exports = { after };
