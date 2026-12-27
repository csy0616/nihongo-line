/*
 * 간격 반복(라이트너 상자).
 * 맞히면 상자가 한 칸 올라가 다음 복습이 멀어지고, 틀리면 첫 상자로 돌아간다.
 * 아직 복습할 때가 아닌 항목을 맞히면 간격을 늘리지 않는다. 벼락치기로 상자만 올라가는 것을 막기 위해서다.
 */
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const INTERVALS = [10 * MINUTE, 1 * DAY, 2 * DAY, 4 * DAY, 7 * DAY, 14 * DAY, 30 * DAY];
const MAX_BOX = INTERVALS.length - 1;
const MASTERED_BOX = 4;

/**
 * @param {{box: number, dueAt: Date} | null} prev 처음 만난 항목이면 null
 */
function nextReview(prev, isCorrect, now = new Date()) {
  if (!isCorrect) return { box: 0, dueAt: new Date(now.getTime() + INTERVALS[0]) };
  if (prev && prev.dueAt > now) return { box: prev.box, dueAt: prev.dueAt };
  const box = prev ? Math.min(prev.box + 1, MAX_BOX) : 1;
  return { box, dueAt: new Date(now.getTime() + INTERVALS[box]) };
}

module.exports = { nextReview, INTERVALS, MAX_BOX, MASTERED_BOX };
