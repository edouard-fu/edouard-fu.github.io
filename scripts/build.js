// @ts-check
// Fetches publication data (PubMed) and citation stats (Google Scholar via SerpAPI)
// and writes them to docs/data/publications.js, which the publications page reads.

const { getJson } = require("serpapi");
const path = require('path');
const fs = require('fs');

const ME = 'Fu EL';

// Papers where Edouard is shared first author although not listed first.
const SHARED_FIRST_AUTHOR = ['34826514', '36280224'];

// Topics for the filter on the publications page: the research lines on the home page.
// Each paper's topics are set by hand in scripts/paper-topics.csv (pmid,topics,title;
// several topics separated by ";"). Papers not in that file yet get a guess based on
// keywords in the title, and the build log lists them so you can add them to the file.
const TOPICS = [
    { id: 'pharmacoepi', label: 'Cardiometabolic and renal pharmacoepidemiology',
      pattern: /target trial|emulat|causal|propensity|weighting|pharmaco|inhibitor|agonist|versus|\bvs\.?\b|drug|medication|therap|treat|stopping|initiat|anticoagul|metformin|statin/i },
    { id: 'ckd', label: 'Diagnosis and epidemiology of chronic kidney disease',
      pattern: /glomerular filtration|\be?GFR\b|CKD|chronic kidney disease|cystatin|creatinine|albuminuria|kidney function|kidney health/i },
    { id: 'personalized', label: 'Personalized medicine',
      pattern: /heterogene|personali[sz]|individuali[sz]|prediction|risk equation|risk score|risk-based|machine learning|subgroup/i },
    { id: 'other', label: 'Other', pattern: null },
];
const TOPIC_FILE = path.join(__dirname, 'paper-topics.csv');

// pmid -> [topic ids], from scripts/paper-topics.csv
const readTopicFile = () => {
    const known = new Set(TOPICS.map((topic) => topic.id));
    const map = new Map();
    if (!fs.existsSync(TOPIC_FILE)) return map;
    fs.readFileSync(TOPIC_FILE, 'utf-8').split(/\r?\n/).slice(1).forEach((line) => {
        const [pmid, topics] = line.split(',');
        if (!pmid || !topics) return;
        const ids = topics.split(';').map((t) => t.trim()).filter(Boolean);
        ids.filter((id) => !known.has(id)).forEach((id) =>
            console.warn(`paper-topics.csv: unknown topic "${id}" for PMID ${pmid}`));
        map.set(pmid.trim(), ids.filter((id) => known.has(id)));
    });
    return map;
};
const TOPIC_MAP = readTopicFile();

const guessTopics = (title) => {
    const ids = TOPICS.filter((topic) => topic.pattern && topic.pattern.test(title)).map((topic) => topic.id);
    return ids.length ? ids : ['other'];
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const getJsonFromUrl = async (url) => {
    const fetch = (await import('node-fetch')).default;
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Error: ${response.status}`);
    }
    return response.json();
};

// Turn a PubMed esummary record into the fields the publications page needs.
const toPaper = (record) => {
    const authors = record.authors
        .filter((author) => author.authtype === 'Author')
        .map((author) => (author.name === 'Fu E' ? ME : author.name));
    const myIndex = authors.indexOf(ME);
    const lastAuthor = record.lastauthor === 'Fu E' ? ME : record.lastauthor;

    // sortpubdate is always filled in, e.g. "2026/11/01 00:00"
    const [year, month] = record.sortpubdate.split(/[/ ]/);
    const inPress = !record.volume;
    const title = record.title.trim().replace(/\.$/, '');

    return {
        pmid: record.uid,
        title,
        journal: record.source,
        journalFull: record.fulljournalname,
        authors,
        year,
        date: `${MONTHS[Number(month) - 1] ?? ''} ${year}`.trim(),
        sortDate: record.sortpubdate,
        inPress,
        isFirst: myIndex === 0 || SHARED_FIRST_AUTHOR.includes(record.uid),
        isLast: lastAuthor === ME,
        topics: TOPIC_MAP.get(record.uid) ?? guessTopics(title),
        topicsGuessed: !TOPIC_MAP.has(record.uid),
    };
};

const scrapePubmed = async () => {
    const base = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
    const searchTerm = encodeURIComponent('Fu, EL OR 37397081');
    const search = await getJsonFromUrl(`${base}esearch.fcgi?db=pubmed&retmode=json&retmax=500&term=${searchTerm}`);
    const ids = search.esearchresult.idlist.join(',');
    const summary = await getJsonFromUrl(`${base}esummary.fcgi?db=pubmed&retmode=json&id=${ids}`);

    const papers = summary.result.uids
        .map((uid) => toPaper(summary.result[uid]))
        .sort((a, b) => b.sortDate.localeCompare(a.sortDate));

    papers.filter((p) => p.topicsGuessed).forEach((p) => console.warn(
        `New paper not in scripts/paper-topics.csv, guessed topic(s) "${p.topics.join(';')}": ${p.pmid},${p.title}`));

    // Journals for the filter menu, most frequent first
    const journalCounts = new Map();
    papers.forEach((paper) => journalCounts.set(paper.journal, (journalCounts.get(paper.journal) ?? 0) + 1));
    const journals = [...journalCounts]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const topics = TOPICS
        .map(({ id, label }) => ({ id, label, count: papers.filter((p) => p.topics.includes(id)).length }))
        .filter((topic) => topic.count > 0);

    return {
        papers,
        journals,
        topics,
        numberOfPapers: papers.length,
        firstAuthorships: papers.filter((p) => p.isFirst).length,
        lastAuthorships: papers.filter((p) => p.isLast).length,
    };
};

// Total citations and h-index from Google Scholar. Returns nulls if unavailable,
// so the rest of the site still builds.
const scrapeScholar = async () => {
    if (!process.env.SERPAPI_KEY) {
        console.warn('SERPAPI_KEY not set: skipping Google Scholar stats.');
        return { citations: null, hIndex: null };
    }
    try {
        const citationInfo = await getJson({
            engine: "google_scholar_author",
            author_id: "zqb-X38AAAAJ",
            api_key: process.env.SERPAPI_KEY
        });
        let citations = null, hIndex = null;
        citationInfo.cited_by.table.forEach((entry) => {
            if (entry.citations) citations = entry.citations.all;
            else if (entry.h_index) hIndex = entry.h_index.all;
        });
        return { citations, hIndex };
    } catch (error) {
        console.error('Error occurred while fetching Google Scholar stats:', error);
        return { citations: null, hIndex: null };
    }
};

const DATA_FILE = path.join(__dirname, '..', 'docs', 'data', 'publications.js');
const DATA_PREFIX = 'window.PUBLICATIONS = ';

// Values from the previous data file, used when Google Scholar is unavailable.
const readPreviousData = () => {
    try {
        const text = fs.readFileSync(DATA_FILE, 'utf-8');
        return JSON.parse(text.slice(text.indexOf(DATA_PREFIX) + DATA_PREFIX.length).trim().replace(/;$/, ''));
    } catch {
        return null;
    }
};

const main = async () => {
    const [pubs, scholar] = await Promise.all([scrapePubmed(), scrapeScholar()]);
    const previous = readPreviousData();
    const previousStat = (label) => previous?.stats?.find((stat) => stat.label === label)?.value ?? null;

    const stats = [
        { value: pubs.numberOfPapers, label: 'papers' },
        { value: pubs.firstAuthorships, label: 'first-author' },
        { value: pubs.lastAuthorships, label: 'senior-author' },
        { value: scholar.citations ?? previousStat('citations'), label: 'citations' },
        { value: scholar.hIndex ?? previousStat('h-index'), label: 'h-index' },
    ].filter((stat) => stat.value !== null && stat.value !== undefined);

    console.log(stats.map((s) => `${s.label}: ${s.value}`).join('\n'));

    // The publications page (docs/pages/publications.html) draws itself from this file.
    const data = {
        updated: new Date().toISOString().slice(0, 10),
        me: ME,
        stats,
        journals: pubs.journals,
        topics: pubs.topics,
        papers: pubs.papers.map(({ sortDate, topicsGuessed, date, inPress, ...paper }) => paper),
    };
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE,
        '// Generated by scripts/build.js from PubMed and Google Scholar. Do not edit by hand.\n' +
        DATA_PREFIX + JSON.stringify(data, null, 1) + ';\n');

    console.log(`Wrote ${path.relative(process.cwd(), DATA_FILE)} (${pubs.papers.length} papers).`);
};

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
