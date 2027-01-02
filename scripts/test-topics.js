// Checks the topic guesser: each labelled paper in scripts/paper-topics.csv is hidden
// in turn and guessed from all the others. Run with: npm run test-topics
const { readLabels, createClassifier, keywordTopics } = require('./topics');

const labels = readLabels();
const misses = [];
let hits = 0, keywordHits = 0, similarHits = 0;

labels.forEach((paper, i) => {
    const others = labels.filter((_, j) => j !== i);
    const guess = createClassifier(others)(paper.title);
    const ok = (ids) => ids.length > 0 && ids.every((id) => paper.topics.includes(id));
    if (ok(guess.topics)) hits++;
    else misses.push(`  ${paper.topics.join(';').padEnd(20)} guessed ${guess.topics.join(';').padEnd(20)} ${paper.title.slice(0, 80)}`);
    if (ok(keywordTopics(paper.title).slice(0, 1))) keywordHits++;
    if (ok(createClassifier(others)(paper.title).neighbours.slice(0, 1).flatMap((n) => n.topics.slice(0, 1)))) similarHits++;
});

const pct = (n) => `${n}/${labels.length} (${Math.round((100 * n) / labels.length)}%)`;
console.log(`Guess correct (every guessed topic is one of your topics): ${pct(hits)}`);
console.log(`  for comparison, keywords alone:           ${pct(keywordHits)}`);
console.log(`  for comparison, most similar paper alone: ${pct(similarHits)}`);
console.log(`\nWrong guesses:\n${misses.join('\n')}`);
