/* 급수와 한자 단계의 이름. JLPT는 공식 단어, 한자 목록이 없어 급수는 모두 어림이다. */
const LEVELS = [5, 4, 3, 2, 1];
const PACK_SIZE = 20; // 단어 묶음 하나의 크기

/** 0은 급수 목록에는 없지만 생활에서 쓰는 단어 */
const levelName = (level) => (level === 0 ? '생활' : `N${level}`);

/** 한자 1~6단계는 일본 초등학교 학년, 7~9단계는 나머지 상용한자다. */
const gradeName = (grade) => (grade <= 6 ? `초등 ${grade}학년` : `상용 ${grade - 6}단계`);

/** 급수마다 끝내야 할 한자 단계 */
const GRADE_TO = { 5: 1, 4: 2, 3: 4, 2: 7, 1: 9 };
const levelOfGrade = (grade) => LEVELS.find((l) => grade <= GRADE_TO[l]);

module.exports = { LEVELS, PACK_SIZE, GRADE_TO, levelName, gradeName, levelOfGrade };
