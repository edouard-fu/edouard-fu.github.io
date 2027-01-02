// @ts-check
// Topics for the filter on the publications page, by type of clinical question.
//
// Each paper's topics are set by hand in scripts/paper-topics.csv (pmid,topics,title;
// several topics separated by ";"). That file always wins.
//
// A new paper that is not in the file yet gets a guess that combines two things:
//  1. Similar papers: the title is compared with the titles of all hand-labelled papers
//     (word overlap, with rare words counting more than common ones). The most similar
//     papers vote for their topics, weighted by how similar they are. Every paper you
//     add or correct in paper-topics.csv therefore improves later guesses.
//  2. Keywords: words in the title that point to a topic (the patterns below).
// The build log prints each guess with the similar papers and keywords behind it,
// so you can check it and add the paper to paper-topics.csv.

const fs = require('fs');
const path = require('path');

// `exclusive`: if this topic's keywords match, the keywords vote for this topic only.
// Used for methods papers, which often also mention treatment words.
const TOPICS = [
    { id: 'diagnosis', label: 'Diagnosis',
      pattern: /accuracy|estimating equation|\bEKFC\b|CKD-EPI|measured (and estimated )?GFR|measured glomerular|cystatin C testing|independent of measured|prevalence/i },
    { id: 'prognosis', label: 'Prognosis',
      pattern: /predict|risk equation|risk score|risk model|EuroSCORE|KFRE|validation of|external validation|prognos|risks? of|outcomes|associated with|mortality|decline|progression/i },
    { id: 'treatment', label: 'Treatment',
      pattern: /target trial|emulat|inhibit|agonist|antagonist|blockade|blocker|binder|occlusion|versus|\bvs\.?\b|drug|medication|therapy\b|treated|treatment with|stopping|continuing|initiating|anticoagul|metformin|\bstatins?\b|SGLT|GLP-?1|DPP-?4|finerenone|dialysis initiation|valve replacement|masks?\b/i },
    { id: 'methods', label: 'Methodological', exclusive: true,
      pattern: /method|bias|confounding|propensity|causal (inference|\(?treatment\)? effects?)|do not identify|time zero|study design|introduction to|what, why|reporting|endpoint|comment on/i },
    { id: 'other', label: 'Other', pattern: null },
];

// Tuning. Checked with scripts/test-topics.js, which guesses every labelled paper
// from all the others and reports how often the guess matches your label.
const NEIGHBOURS = 5;        // how many similar papers vote
const KEYWORD_WEIGHT = 0.5;  // keyword vote relative to the similar-papers vote (which sums to 1)
const SECOND_TOPIC = 0.95;    // give a second topic if it scores at least this share of the best

const TOPIC_FILE = path.join(__dirname, 'paper-topics.csv');

// Hand labels: [{ pmid, topics: [ids], title }]
const readLabels = (file = TOPIC_FILE) => {
    const known = new Set(TOPICS.map((topic) => topic.id));
    if (!fs.existsSync(file)) return [];
    return fs.readFileSync(file, 'utf-8').split(/\r?\n/).slice(1).flatMap((line) => {
        const [pmid, topics, ...title] = line.split(',');
        if (!pmid || !topics) return [];
        const ids = topics.split(';').map((t) => t.trim()).filter(Boolean);
        ids.filter((id) => !known.has(id)).forEach((id) =>
            console.warn(`paper-topics.csv: unknown topic "${id}" for PMID ${pmid}`));
        return [{ pmid: pmid.trim(), topics: ids.filter((id) => known.has(id)), title: title.join(',') }];
    });
};

const STOPWORDS = new Set(('a an and are as at be by for from in into is it its of on or the to with ' +
    'among after before between during using use versus vs patients people persons individuals adults ' +
    'study studies cohort population based data routine care clinical practice new').split(' '));

// Words of a title, lightly normalised, plus word pairs ("target trial", "kidney function").
const tokens = (title) => {
    const words = title.toLowerCase().replace(/[^a-z0-9-]+/g, ' ').split(' ')
        .filter((w) => w.length > 1 && !STOPWORDS.has(w))
        .map((w) => w.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1'));
    const pairs = words.slice(1).map((w, i) => `${words[i]} ${w}`);
    return [...words, ...pairs];
};

const keywordTopics = (title) => {
    const exclusive = TOPICS.find((topic) => topic.exclusive && topic.pattern && topic.pattern.test(title));
    if (exclusive) return [exclusive.id];
    return TOPICS.filter((topic) => topic.pattern && topic.pattern.test(title)).map((topic) => topic.id);
};

// Build a classifier from hand-labelled papers. Returns guess(title) ->
// { topics, neighbours: [{ title, topics, similarity }], keywords: [ids] }
const createClassifier = (labels) => {
    const docs = labels.filter((l) => l.topics.length && l.title).map((l) => ({ ...l, words: tokens(l.title) }));
    const docFreq = new Map();
    docs.forEach((d) => new Set(d.words).forEach((w) => docFreq.set(w, (docFreq.get(w) ?? 0) + 1)));
    const idf = (w) => Math.log((docs.length + 1) / ((docFreq.get(w) ?? 0) + 1));

    const vector = (words) => {
        const v = new Map();
        words.forEach((w) => v.set(w, (v.get(w) ?? 0) + idf(w)));
        const norm = Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0)) || 1;
        v.forEach((x, w) => v.set(w, x / norm));
        return v;
    };
    docs.forEach((d) => { d.vector = vector(d.words); });
    const cosine = (a, b) => { let s = 0; a.forEach((x, w) => { s += x * (b.get(w) ?? 0); }); return s; };

    return (title) => {
        const v = vector(tokens(title));
        const neighbours = docs
            .map((d) => ({ title: d.title, topics: d.topics, similarity: cosine(v, d.vector) }))
            .filter((n) => n.similarity > 0)
            .sort((a, b) => b.similarity - a.similarity)
            .slice(0, NEIGHBOURS);

        const score = new Map();
        const add = (id, x) => score.set(id, (score.get(id) ?? 0) + x);
        const total = neighbours.reduce((s, n) => s + n.similarity, 0);
        neighbours.forEach((n) => n.topics.forEach((id) => add(id, n.similarity / total / n.topics.length)));
        const keywords = keywordTopics(title);
        // Methods words are a strong signal: a methods paper only resembles the papers it is about.
        if (TOPICS.some((topic) => topic.exclusive && topic.id === keywords[0])) {
            return { topics: keywords, neighbours, keywords };
        }
        keywords.forEach((id) => add(id, KEYWORD_WEIGHT / keywords.length));

        const ranked = [...score].sort((a, b) => b[1] - a[1]);
        if (!ranked.length) return { topics: ['other'], neighbours, keywords };
        const best = ranked[0][1];
        const topics = ranked.filter(([, x], i) => i === 0 || (i === 1 && x >= SECOND_TOPIC * best)).map(([id]) => id);
        return { topics, neighbours, keywords };
    };
};

module.exports = { TOPICS, TOPIC_FILE, readLabels, createClassifier, keywordTopics };
