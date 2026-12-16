/**
 * server/utils/nlp.js
 *
 * Classical NLP utilities for ResumeIQ.
 * Plain JavaScript, no heavy dependencies. Each step is commented clearly
 * because this module is meant to be explained in a project viva.
 *
 * Pipeline overview:
 *   1. Tokenize text (lowercase, keep tech tokens like node.js/c++/ci/cd)
 *   2. Remove stopwords and apply a light stemmer
 *   3. Build unigram + bigram features
 *   4. Compute TF-IDF vectors (smoothed IDF)
 *   5. Measure cosine similarity between resume and JD vectors
 *   6. Extract skills via a rule-based dictionary (simple NER-style matching)
 *   7. Combine cosine similarity and skill match into a final nlpScore
 */

// ---------------------------------------------------------------------------
// 1) STOPWORDS
// Common English function words that carry little meaning for matching.
// We keep this small and explicit so it is easy to explain and extend.
// ---------------------------------------------------------------------------
const STOPWORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and',
  'any', 'are', 'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below',
  'between', 'both', 'but', 'by', 'can', 'could', 'did', 'do', 'does', 'doing',
  'down', 'during', 'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have',
  'having', 'he', 'her', 'here', 'hers', 'herself', 'him', 'himself', 'his', 'how',
  'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'just', 'me', 'more',
  'most', 'my', 'myself', 'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once',
  'only', 'or', 'other', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 's',
  'same', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their',
  'theirs', 'them', 'themselves', 'then', 'there', 'these', 'they', 'this', 'those',
  'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were',
  'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'will', 'with',
  'you', 'your', 'yours', 'yourself', 'yourselves', 'also', 'etc', 'per', 'via',
  'within', 'without', 'able', 'using', 'use', 'used', 'work', 'working', 'including'
]);

// ---------------------------------------------------------------------------
// 2) LIGHT STEMMER
// A very small rule-based stemmer (not a full Porter stemmer) that strips
// common English suffixes. This reduces word variants to a shared root, e.g.
// "developing", "developed" -> "develop". We keep it conservative to avoid
// mangling short/technical tokens.
// ---------------------------------------------------------------------------
function stemToken(token) {
  // Do not stem very short tokens or tokens that look like tech names/numbers.
  if (token.length <= 3) return token;
  if (/\d/.test(token)) return token;
  if (token.includes('.') || token.includes('+') || token.includes('#')) return token;

  let t = token;
  // Order matters: try longer suffixes first.
  if (t.endsWith('ingly') && t.length > 7) t = t.slice(0, -5);
  else if (t.endsWith('edly') && t.length > 6) t = t.slice(0, -4);
  else if (t.endsWith('ing') && t.length > 6) t = t.slice(0, -3);
  else if (t.endsWith('edly') && t.length > 6) t = t.slice(0, -2);
  else if (t.endsWith('ed') && t.length > 5) t = t.slice(0, -2);
  else if (t.endsWith('ly') && t.length > 5) t = t.slice(0, -2);
  else if (t.endsWith('ies') && t.length > 6) t = t.slice(0, -3) + 'y';
  else if (t.endsWith('es') && t.length > 5) t = t.slice(0, -2);
  else if (t.endsWith('s') && t.length > 4 && !t.endsWith('ss')) t = t.slice(0, -1);

  return t.length >= 3 ? t : token;
}

// ---------------------------------------------------------------------------
// 3) TOKENIZER
// - Lowercases text
// - Preserves important tech tokens: node.js, c++, c#, ci/cd, .net, etc.
// - Replaces other punctuation with spaces
// - Splits on whitespace
// - Removes stopwords and applies stemming
// Returns an array of normalized tokens.
// ---------------------------------------------------------------------------
function tokenize(text) {
  if (!text || typeof text !== 'string') return [];

  let s = text.toLowerCase();

  // Protect a few common multi-char tech tokens by replacing them with placeholders.
  // This lets us keep symbols that would otherwise be stripped as punctuation.
  const protectedMap = [
    ['node.js', 'nodejs_tok'],
    ['c++', 'cplusplus_tok'],
    ['c#', 'csharp_tok'],
    ['ci/cd', 'cicd_tok'],
    ['.net', 'dotnet_tok'],
    ['asp.net', 'aspdotnet_tok'],
    ['vue.js', 'vuejs_tok'],
    ['next.js', 'nextjs_tok'],
    ['nuxt.js', 'nuxtjs_tok'],
    ['react.js', 'reactjs_tok'],
    ['express.js', 'expressjs_tok'],
    ['nest.js', 'nestjs_tok'],
    ['d3.js', 'd3js_tok'],
    ['three.js', 'threejs_tok'],
  ];

  for (const [from, to] of protectedMap) {
    // Replace all occurrences.
    s = s.split(from).join(` ${to} `);
  }

  // Keep letters, digits, spaces, and a few symbols that appear inside tokens.
  // Replace everything else with a space.
  s = s.replace(/[^a-z0-9\s_+#./-]/g, ' ');

  // Split on whitespace.
  const rawTokens = s.split(/\s+/).filter(Boolean);

  // Map placeholders back to canonical token forms.
  const unprotect = {
    nodejs_tok: 'nodejs',
    cplusplus_tok: 'cplusplus',
    csharp_tok: 'csharp',
    cicd_tok: 'cicd',
    dotnet_tok: 'dotnet',
    aspdotnet_tok: 'aspdotnet',
    vuejs_tok: 'vuejs',
    nextjs_tok: 'nextjs',
    nuxtjs_tok: 'nuxtjs',
    reactjs_tok: 'reactjs',
    expressjs_tok: 'expressjs',
    nestjs_tok: 'nestjs',
    d3js_tok: 'd3js',
    threejs_tok: 'threejs',
  };

  const tokens = [];
  for (const raw of rawTokens) {
    const mapped = unprotect[raw] || raw;
    // Drop pure punctuation/empty leftovers.
    const cleaned = mapped.replace(/^[._/-]+|[._/-]+$/g, '');
    if (!cleaned) continue;
    if (STOPWORDS.has(cleaned)) continue;
    // Keep the original cleaned token for skill matching later; stemmed form
    // is used as the feature for TF-IDF.
    const stemmed = stemToken(cleaned);
    if (!stemmed || STOPWORDS.has(stemmed)) continue;
    tokens.push(stemmed);
  }

  return tokens;
}

// A variant that keeps tokens without stemming/stopword removal beyond basic
// cleanup. Used for skill extraction where exact surface forms matter.
function tokenizeRaw(text) {
  if (!text || typeof text !== 'string') return [];
  let s = text.toLowerCase();

  const protectedMap = [
    ['node.js', 'nodejs_tok'],
    ['c++', 'cplusplus_tok'],
    ['c#', 'csharp_tok'],
    ['ci/cd', 'cicd_tok'],
    ['.net', 'dotnet_tok'],
    ['asp.net', 'aspdotnet_tok'],
    ['vue.js', 'vuejs_tok'],
    ['next.js', 'nextjs_tok'],
    ['nuxt.js', 'nuxtjs_tok'],
    ['react.js', 'reactjs_tok'],
    ['express.js', 'expressjs_tok'],
    ['nest.js', 'nestjs_tok'],
    ['d3.js', 'd3js_tok'],
    ['three.js', 'threejs_tok'],
  ];
  for (const [from, to] of protectedMap) s = s.split(from).join(` ${to} `);
  s = s.replace(/[^a-z0-9\s_+#./-]/g, ' ');
  const rawTokens = s.split(/\s+/).filter(Boolean);
  const unprotect = {
    nodejs_tok: 'nodejs', cplusplus_tok: 'cplusplus', csharp_tok: 'csharp',
    cicd_tok: 'cicd', dotnet_tok: 'dotnet', aspdotnet_tok: 'aspdotnet',
    vuejs_tok: 'vuejs', nextjs_tok: 'nextjs', nuxtjs_tok: 'nuxtjs',
    reactjs_tok: 'reactjs', expressjs_tok: 'expressjs', nestjs_tok: 'nestjs',
    d3js_tok: 'd3js', threejs_tok: 'threejs',
  };
  return rawTokens.map((t) => unprotect[t] || t).map((t) => t.replace(/^[._/-]+|[._/-]+$/g, '')).filter(Boolean);
}

// ---------------------------------------------------------------------------
// 4) BIGRAMS
// Bigrams capture short phrases like "machine learning" or "rest api" that
// carry more meaning than unigrams alone.
// ---------------------------------------------------------------------------
function extractBigrams(tokens) {
  const bigrams = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    // Join with a space to form a readable feature name.
    bigrams.push(`${tokens[i]} ${tokens[i + 1]}`);
  }
  return bigrams;
}

// ---------------------------------------------------------------------------
// 5) TF-IDF
// TF  (term frequency)  = count(term in doc) / total terms in doc
// IDF (inverse doc freq)= ln((1 + N) / (1 + df)) + 1  (smoothed)
// TF-IDF = TF * IDF
//
// We build vectors over a corpus of documents (e.g. [resumeText, jdText]).
// The return value includes:
//   - vocabulary: array of terms
//   - idf: Map(term -> idf)
//   - vectors: array of Map(term -> tfidf weight), one per document
// ---------------------------------------------------------------------------
function buildTfIdf(documents) {
  // Tokenize each document into features = unigrams + bigrams.
  const docTokens = documents.map((doc) => {
    const unigrams = tokenize(doc);
    const bigrams = extractBigrams(unigrams);
    return [...unigrams, ...bigrams];
  });

  const N = docTokens.length;
  const docFreq = new Map(); // term -> number of docs containing term
  const termFreqs = [];     // per-doc Map(term -> count)

  for (const tokens of docTokens) {
    const tf = new Map();
    const seen = new Set();
    for (const t of tokens) {
      tf.set(t, (tf.get(t) || 0) + 1);
      if (!seen.has(t)) {
        seen.add(t);
        docFreq.set(t, (docFreq.get(t) || 0) + 1);
      }
    }
    termFreqs.push(tf);
  }

  // Build vocabulary (sorted for determinism).
  const vocabulary = Array.from(docFreq.keys()).sort();

  // Compute smoothed IDF for each term.
  const idf = new Map();
  for (const term of vocabulary) {
    const df = docFreq.get(term) || 0;
    idf.set(term, Math.log((1 + N) / (1 + df)) + 1);
  }

  // Compute TF-IDF vector per document.
  const vectors = termFreqs.map((tf) => {
    const vec = new Map();
    let total = 0;
    for (const count of tf.values()) total += count;
    if (total === 0) return vec;
    for (const [term, count] of tf.entries()) {
      const tfVal = count / total;
      const tfidf = tfVal * (idf.get(term) || 0);
      if (tfidf > 0) vec.set(term, tfidf);
    }
    return vec;
  });

  return { vocabulary, idf, vectors, docTokens };
}

// ---------------------------------------------------------------------------
// 6) COSINE SIMILARITY
// cosine(A, B) = (A . B) / (||A|| * ||B||)
// Vectors are Maps of term -> weight. Returns a number in [0, 1].
// ---------------------------------------------------------------------------
function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.size === 0 || vecB.size === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const [term, a] of vecA.entries()) {
    normA += a * a;
    const b = vecB.get(term);
    if (b) dot += a * b;
  }
  for (const b of vecB.values()) {
    normB += b * b;
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// ---------------------------------------------------------------------------
// 6b) JD COVERAGE
// Measures how much of the job description's important vocabulary is covered
// by the resume. Uses TF-IDF weights (unigrams + bigrams, after stopword
// removal/stemming) so important JD terms count more than common ones.
//
// coverage = sum(weight of JD terms found in resume) / sum(weight of all JD terms) * 100
//
// This is more intuitive for screening than cosine alone because cosine is
// dragged down by resume length/extra content; coverage answers
// "how much of the JD did this candidate address?".
// ---------------------------------------------------------------------------
function computeCoverage(resumeVec, jdVec) {
  if (!jdVec || jdVec.size === 0) return 0;
  let totalWeight = 0;
  let coveredWeight = 0;
  for (const [term, weight] of jdVec.entries()) {
    totalWeight += weight;
    if (resumeVec && resumeVec.has(term)) {
      coveredWeight += weight;
    }
  }
  if (totalWeight === 0) return 0;
  return (coveredWeight / totalWeight) * 100;
}

// ---------------------------------------------------------------------------
// 7) SKILLS DICTIONARY (rule-based skill extraction / simple NER)
// Each entry: { canonical: string, aliases: string[] }
// - canonical: the normalized name we return
// - aliases: surface forms to look for (lowercased). The canonical is also matched.
// Matching is done on raw tokens and on the raw lowercased text for multi-word skills.
// ---------------------------------------------------------------------------
const SKILLS = [
  // Languages
  { canonical: 'javascript', aliases: ['js', 'javascript', 'ecmascript'] },
  { canonical: 'typescript', aliases: ['ts', 'typescript'] },
  { canonical: 'python', aliases: ['python', 'py'] },
  { canonical: 'java', aliases: ['java'] },
  { canonical: 'c', aliases: ['c'] },
  { canonical: 'c++', aliases: ['cplusplus', 'c++', 'cpp'] },
  { canonical: 'c#', aliases: ['csharp', 'c#', 'c sharp'] },
  { canonical: 'go', aliases: ['golang', 'go'] },
  { canonical: 'rust', aliases: ['rust'] },
  { canonical: 'ruby', aliases: ['ruby'] },
  { canonical: 'php', aliases: ['php'] },
  { canonical: 'swift', aliases: ['swift'] },
  { canonical: 'kotlin', aliases: ['kotlin'] },
  { canonical: 'scala', aliases: ['scala'] },
  { canonical: 'r', aliases: ['r language', 'rlang'] },
  { canonical: 'matlab', aliases: ['matlab'] },
  { canonical: 'sql', aliases: ['sql'] },
  { canonical: 'bash', aliases: ['bash', 'shell', 'shell scripting'] },
  { canonical: 'powershell', aliases: ['powershell'] },
  { canonical: 'html', aliases: ['html', 'html5'] },
  { canonical: 'css', aliases: ['css', 'css3'] },
  { canonical: 'sass', aliases: ['sass', 'scss'] },

  // Frontend
  { canonical: 'react', aliases: ['react', 'reactjs', 'react.js'] },
  { canonical: 'next.js', aliases: ['nextjs', 'next.js', 'next'] },
  { canonical: 'vue', aliases: ['vue', 'vuejs', 'vue.js'] },
  { canonical: 'nuxt.js', aliases: ['nuxt', 'nuxtjs', 'nuxt.js'] },
  { canonical: 'angular', aliases: ['angular', 'angularjs'] },
  { canonical: 'svelte', aliases: ['svelte', 'sveltekit'] },
  { canonical: 'redux', aliases: ['redux', 'redux toolkit'] },
  { canonical: 'tailwind css', aliases: ['tailwind', 'tailwindcss', 'tailwind css'] },
  { canonical: 'bootstrap', aliases: ['bootstrap'] },
  { canonical: 'jquery', aliases: ['jquery'] },
  { canonical: 'webpack', aliases: ['webpack'] },
  { canonical: 'vite', aliases: ['vite'] },
  { canonical: 'babel', aliases: ['babel'] },

  // Backend
  { canonical: 'node.js', aliases: ['node', 'nodejs', 'node.js'] },
  { canonical: 'express', aliases: ['express', 'expressjs', 'express.js'] },
  { canonical: 'nestjs', aliases: ['nestjs', 'nest.js', 'nest'] },
  { canonical: 'django', aliases: ['django'] },
  { canonical: 'flask', aliases: ['flask'] },
  { canonical: 'fastapi', aliases: ['fastapi', 'fast api'] },
  { canonical: 'spring', aliases: ['spring', 'spring boot', 'springboot'] },
  { canonical: 'rails', aliases: ['rails', 'ruby on rails'] },
  { canonical: 'laravel', aliases: ['laravel'] },
  { canonical: '.net', aliases: ['dotnet', '.net', 'aspdotnet', 'asp.net'] },
  { canonical: 'graphql', aliases: ['graphql', 'graph ql'] },
  { canonical: 'rest api', aliases: ['rest', 'rest api', 'restful', 'restful api'] },
  { canonical: 'grpc', aliases: ['grpc'] },
  { canonical: 'microservices', aliases: ['microservices', 'microservice'] },

  // Databases
  { canonical: 'mysql', aliases: ['mysql'] },
  { canonical: 'postgresql', aliases: ['postgresql', 'postgres', 'psql'] },
  { canonical: 'mongodb', aliases: ['mongodb', 'mongo'] },
  { canonical: 'redis', aliases: ['redis'] },
  { canonical: 'sqlite', aliases: ['sqlite'] },
  { canonical: 'oracle', aliases: ['oracle', 'oracle db'] },
  { canonical: 'sql server', aliases: ['sql server', 'mssql', 'microsoft sql server'] },
  { canonical: 'dynamodb', aliases: ['dynamodb', 'dynamo db'] },
  { canonical: 'elasticsearch', aliases: ['elasticsearch', 'elastic search'] },
  { canonical: 'firebase', aliases: ['firebase', 'firestore'] },
  { canonical: 'cassandra', aliases: ['cassandra'] },
  { canonical: 'mongoose', aliases: ['mongoose'] },
  { canonical: 'prisma', aliases: ['prisma'] },

  // Cloud / DevOps
  { canonical: 'aws', aliases: ['aws', 'amazon web services'] },
  { canonical: 'azure', aliases: ['azure', 'microsoft azure'] },
  { canonical: 'gcp', aliases: ['gcp', 'google cloud', 'google cloud platform'] },
  { canonical: 'docker', aliases: ['docker', 'dockerfile'] },
  { canonical: 'kubernetes', aliases: ['kubernetes', 'k8s'] },
  { canonical: 'terraform', aliases: ['terraform'] },
  { canonical: 'ansible', aliases: ['ansible'] },
  { canonical: 'jenkins', aliases: ['jenkins'] },
  { canonical: 'github actions', aliases: ['github actions', 'gh actions'] },
  { canonical: 'ci/cd', aliases: ['cicd', 'ci/cd', 'ci cd', 'continuous integration', 'continuous deployment'] },
  { canonical: 'linux', aliases: ['linux', 'unix'] },
  { canonical: 'nginx', aliases: ['nginx'] },
  { canonical: 'git', aliases: ['git', 'version control'] },
  { canonical: 'github', aliases: ['github'] },
  { canonical: 'gitlab', aliases: ['gitlab'] },

  // Data / ML / AI
  { canonical: 'machine learning', aliases: ['machine learning', 'ml'] },
  { canonical: 'deep learning', aliases: ['deep learning', 'dl'] },
  { canonical: 'nlp', aliases: ['nlp', 'natural language processing'] },
  { canonical: 'computer vision', aliases: ['computer vision', 'cv'] },
  { canonical: 'tensorflow', aliases: ['tensorflow', 'tf'] },
  { canonical: 'pytorch', aliases: ['pytorch', 'torch'] },
  { canonical: 'scikit-learn', aliases: ['scikit-learn', 'sklearn', 'scikit learn'] },
  { canonical: 'pandas', aliases: ['pandas'] },
  { canonical: 'numpy', aliases: ['numpy'] },
  { canonical: 'matplotlib', aliases: ['matplotlib'] },
  { canonical: 'data analysis', aliases: ['data analysis', 'data analytics'] },
  { canonical: 'data science', aliases: ['data science'] },
  { canonical: 'statistics', aliases: ['statistics', 'statistical'] },
  { canonical: 'big data', aliases: ['big data'] },
  { canonical: 'hadoop', aliases: ['hadoop'] },
  { canonical: 'spark', aliases: ['spark', 'apache spark', 'pyspark'] },
  { canonical: 'tableau', aliases: ['tableau'] },
  { canonical: 'power bi', aliases: ['power bi', 'powerbi'] },
  { canonical: 'excel', aliases: ['excel', 'microsoft excel'] },
  { canonical: 'llm', aliases: ['llm', 'large language model', 'large language models'] },
  { canonical: 'prompt engineering', aliases: ['prompt engineering'] },

  // Mobile / Other
  { canonical: 'react native', aliases: ['react native', 'react-native'] },
  { canonical: 'flutter', aliases: ['flutter'] },
  { canonical: 'android', aliases: ['android'] },
  { canonical: 'ios', aliases: ['ios'] },

  // Testing / tools
  { canonical: 'jest', aliases: ['jest'] },
  { canonical: 'mocha', aliases: ['mocha'] },
  { canonical: 'cypress', aliases: ['cypress'] },
  { canonical: 'selenium', aliases: ['selenium'] },
  { canonical: 'junit', aliases: ['junit'] },
  { canonical: 'pytest', aliases: ['pytest'] },
  { canonical: 'postman', aliases: ['postman'] },
  { canonical: 'swagger', aliases: ['swagger', 'openapi'] },
  { canonical: 'jira', aliases: ['jira'] },
  { canonical: 'figma', aliases: ['figma'] },

  // Concepts / practices
  { canonical: 'oop', aliases: ['oop', 'object oriented', 'object-oriented programming'] },
  { canonical: 'data structures', aliases: ['data structures', 'data structure'] },
  { canonical: 'algorithms', aliases: ['algorithms', 'algorithm'] },
  { canonical: 'system design', aliases: ['system design'] },
  { canonical: 'design patterns', aliases: ['design patterns', 'design pattern'] },
  { canonical: 'agile', aliases: ['agile', 'scrum', 'kanban'] },
  { canonical: 'tdd', aliases: ['tdd', 'test driven development'] },
  { canonical: 'api design', aliases: ['api design'] },
  { canonical: 'security', aliases: ['security', 'cybersecurity', 'application security'] },
  { canonical: 'networking', aliases: ['networking', 'computer networks'] },
  { canonical: 'operating systems', aliases: ['operating systems', 'os concepts'] },

  // Soft skills
  { canonical: 'communication', aliases: ['communication', 'communication skills'] },
  { canonical: 'leadership', aliases: ['leadership', 'team leadership'] },
  { canonical: 'teamwork', aliases: ['teamwork', 'team work', 'collaboration'] },
  { canonical: 'problem solving', aliases: ['problem solving', 'problem-solving'] },
  { canonical: 'critical thinking', aliases: ['critical thinking'] },
  { canonical: 'time management', aliases: ['time management'] },
  { canonical: 'mentoring', aliases: ['mentoring', 'mentorship'] },
  { canonical: 'project management', aliases: ['project management'] },
  { canonical: 'presentation', aliases: ['presentation', 'presentations'] },
  { canonical: 'stakeholder management', aliases: ['stakeholder management'] },
];

// Build a quick lookup structure for alias -> canonical.
// Also keep a list of multi-word aliases for phrase matching in raw text.
const ALIAS_TO_CANONICAL = new Map();
const MULTI_WORD_ALIASES = []; // { alias, canonical }
for (const entry of SKILLS) {
  const all = new Set([entry.canonical, ...entry.aliases]);
  for (const alias of all) {
    const key = alias.toLowerCase().trim();
    if (!key) continue;
    ALIAS_TO_CANONICAL.set(key, entry.canonical);
    if (key.includes(' ')) {
      MULTI_WORD_ALIASES.push({ alias: key, canonical: entry.canonical });
    }
  }
}

// ---------------------------------------------------------------------------
// 8) SKILL EXTRACTION
// Rule-based extraction (a simple form of NER):
// - Normalize text to lowercase
// - Match multi-word aliases as phrases in the raw text
// - Match single-word aliases against raw tokens
// Returns a sorted array of unique canonical skill names.
// ---------------------------------------------------------------------------
function extractSkills(text) {
  if (!text || typeof text !== 'string') return [];

  const lower = text.toLowerCase();
  const found = new Set();

  // Phrase match for multi-word skills (e.g. "machine learning", "rest api").
  for (const { alias, canonical } of MULTI_WORD_ALIASES) {
    if (lower.includes(alias)) found.add(canonical);
  }

  // Token match for single-word skills.
  const rawTokens = tokenizeRaw(text);
  for (const token of rawTokens) {
    const canonical = ALIAS_TO_CANONICAL.get(token);
    if (canonical) {
      found.add(canonical);
      continue;
    }
    // Also try a light lowercase normalized form without trailing punctuation.
    const norm = token.toLowerCase();
    const c2 = ALIAS_TO_CANONICAL.get(norm);
    if (c2) found.add(c2);
  }

  // Special-case a few tokens that get normalized oddly.
  if (/\bc\+\+\b|cplusplus/.test(lower)) found.add('c++');
  if (/\bc#\b|csharp/.test(lower)) found.add('c#');
  if (/\bnode\.js\b|\bnodejs\b/.test(lower)) found.add('node.js');
  if (/\bci\/cd\b|\bcicd\b/.test(lower)) found.add('ci/cd');
  if (/\b\.net\b|\bdotnet\b|\basp\.net\b/.test(lower)) found.add('.net');

  return Array.from(found).sort();
}

// ---------------------------------------------------------------------------
// 9) MAIN SCORING FUNCTION
// Computes NLP match between a resume and a job description.
//
// Steps:
// - Build TF-IDF vectors over [resumeText, jobDescription] (unigrams+bigrams)
// - Compute cosine similarity (0..1)
// - Extract skills from both texts and compute skill match %
// - Build top shared/missing terms by JD TF-IDF weight
// - Combine into final nlpScore
//
// nlpScore = round(0.6 * cosineScore + 0.4 * skillMatchPercent)
// where cosineScore is cosineSimilarity scaled to 0-100.
//
// Returns an object with all fields needed by the API and UI.
// ---------------------------------------------------------------------------
function computeNlpMatch(resumeText, jobDescription) {
  const resume = typeof resumeText === 'string' ? resumeText : '';
  const jd = typeof jobDescription === 'string' ? jobDescription : '';

  // Build TF-IDF vectors over a 2-document corpus: [resume, jd].
  const { vectors } = buildTfIdf([resume, jd]);
  const resumeVec = vectors[0] || new Map();
  const jdVec = vectors[1] || new Map();

  // Cosine similarity in [0,1], then scale to [0,100].
  const cosine = cosineSimilarity(resumeVec, jdVec);
  const cosineScore = cosine * 100;

  // JD coverage: share of the JD's TF-IDF weight covered by resume terms.
  // This captures "how much of the JD did the candidate address?" and is
  // less sensitive to resume length than cosine alone.
  const coverageScore = computeCoverage(resumeVec, jdVec);

  // Skill extraction (rule-based).
  const resumeSkills = extractSkills(resume);
  const jdSkills = extractSkills(jd);
  const resumeSkillSet = new Set(resumeSkills);
  const jdSkillSet = new Set(jdSkills);

  const matchedSkills = jdSkills.filter((s) => resumeSkillSet.has(s));
  const missingSkills = jdSkills.filter((s) => !resumeSkillSet.has(s));

  // Skill match percent: how many JD skills appear in the resume.
  // If JD has no recognized skills, fall back to coverageScore so we don't
  // punish resumes for JDs written in free-form text.
  const skillMatchPercent = jdSkills.length > 0
    ? (matchedSkills.length / jdSkills.length) * 100
    : coverageScore;

  // Final NLP score (viva formula):
  //   nlpScore = round(0.4 * cosineScore + 0.3 * coverageScore + 0.3 * skillMatchPercent)
  // - cosineScore: overall vector similarity (TF-IDF unigrams+bigrams)
  // - coverageScore: how much of the JD's weighted terms the resume covers
  // - skillMatchPercent: explicit JD skill hits (rule-based extraction)
  // The blend keeps the score intuitive for screening and avoids over-penalizing
  // longer resumes (a common cosine limitation).
  const nlpScore = Math.round(0.4 * cosineScore + 0.3 * coverageScore + 0.3 * skillMatchPercent);

  // Top shared/missing terms based on JD TF-IDF weight (most important JD terms first).
  // We ignore very short tokens and tokens that are just numbers.
  const jdTerms = Array.from(jdVec.entries())
    .filter(([term]) => term.length > 2 && !/^\d+$/.test(term))
    .sort((a, b) => b[1] - a[1]);

  const topSharedTerms = [];
  const topMissingTerms = [];
  for (const [term] of jdTerms) {
    if (resumeVec.has(term)) {
      if (topSharedTerms.length < 10) topSharedTerms.push(term);
    } else {
      if (topMissingTerms.length < 10) topMissingTerms.push(term);
    }
    if (topSharedTerms.length >= 10 && topMissingTerms.length >= 10) break;
  }

  // Clamp for safety.
  const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));

  return {
    nlpScore: clamp(nlpScore),
    topSharedTerms,
    topMissingTerms,
    resumeSkills,
    jdSkills,
    matchedSkills,
    missingSkills,
    skillMatchPercent: clamp(skillMatchPercent),
    coverageScore: clamp(coverageScore),
    cosineScore: clamp(cosineScore),
  };
}

// ---------------------------------------------------------------------------
// 10) RANK RESUMES (recruiter / screening mode)
// Ranks multiple resumes against a single job description using the same
// classical NLP pipeline, but with a SHARED corpus so IDF is meaningful
// across the whole batch (a term common to many resumes gets lower IDF).
//
// Steps (commented for viva explanation):
//  1. Validate/normalize inputs.
//  2. Extract JD skills once (rule-based) - the JD is the reference.
//  3. Build ONE TF-IDF corpus: [resume1, resume2, ..., resumeN, JD].
//     - This computes IDF over N+1 documents (the whole batch + JD).
//     - Each document becomes a TF-IDF vector (unigrams + bigrams).
//  4. For each resume, compute cosine similarity between its vector and the JD vector.
//  5. For each resume, compute JD coverage (share of JD TF-IDF weight covered by resume).
//  6. For each resume, compute skill match % against JD skills (same formula as computeNlpMatch).
//  7. Combine: nlpScore = round(0.4 * cosineScore + 0.3 * coverage + 0.3 * skillMatchPercent).
//  8. Build topSharedTerms (JD-important terms also present in the resume).
//  9. Sort by nlpScore descending and assign rank (1 = best).
// ---------------------------------------------------------------------------
function rankResumes(resumes, jobDescription) {
  const jd = typeof jobDescription === 'string' ? jobDescription : '';
  const items = Array.isArray(resumes) ? resumes : [];

  // Step 2: JD skills extracted once (reference set).
  const jdSkills = extractSkills(jd);
  const jdSkillSet = new Set(jdSkills);

  // Step 3: Build one shared TF-IDF corpus over all resumes + JD.
  // Last document is the JD so we can easily pick its vector.
  const docs = items.map((r) => (r && typeof r.text === 'string' ? r.text : ''));
  docs.push(jd);
  const { vectors } = buildTfIdf(docs);
  const jdVec = vectors[vectors.length - 1] || new Map();

  // Precompute JD terms sorted by TF-IDF weight (most important first) for shared-term reporting.
  const jdTerms = Array.from(jdVec.entries())
    .filter(([term]) => term.length > 2 && !/^\d+$/.test(term))
    .sort((a, b) => b[1] - a[1]);

  const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));

  // Steps 4-7: score each resume against the JD.
  const scored = items.map((r, idx) => {
    const name = r && typeof r.name === 'string' ? r.name : Resume ;
    const resumeText = r && typeof r.text === 'string' ? r.text : '';
    const resumeVec = vectors[idx] || new Map();

    // Step 4: cosine similarity (0..1) -> 0..100.
    const cosine = cosineSimilarity(resumeVec, jdVec);
    const cosineScore = cosine * 100;

    // Step 4b: JD coverage - share of JD's TF-IDF weight covered by this resume.
    // More intuitive for screening: rewards covering JD content, not resume brevity.
    const coverageScore = computeCoverage(resumeVec, jdVec);

    // Step 5: skill match % against JD skills.
    const resumeSkills = extractSkills(resumeText);
    const resumeSkillSet = new Set(resumeSkills);
    const matchedSkills = jdSkills.filter((s) => resumeSkillSet.has(s));
    const missingSkills = jdSkills.filter((s) => !resumeSkillSet.has(s));
    const skillMatchPercent = jdSkills.length > 0
      ? (matchedSkills.length / jdSkills.length) * 100
      : coverageScore; // fallback when JD has no recognized skills

    // Step 6: blended NLP score (same formula as computeNlpMatch).
    //   nlpScore = round(0.4 * cosineScore + 0.3 * coverageScore + 0.3 * skillMatchPercent)
    // cosine = overall similarity; coverage = JD addressed; skillMatch = explicit skill hits.
    const nlpScore = Math.round(0.4 * cosineScore + 0.3 * coverageScore + 0.3 * skillMatchPercent);

    // Step 7: top shared terms (JD-important terms present in this resume).
    const topSharedTerms = [];
    for (const [term] of jdTerms) {
      if (resumeVec.has(term)) {
        topSharedTerms.push(term);
        if (topSharedTerms.length >= 10) break;
      }
    }

    return {
      name,
      nlpScore: clamp(nlpScore),
      cosineScore: clamp(cosineScore),
      coverageScore: clamp(coverageScore),
      skillMatchPercent: clamp(skillMatchPercent),
      matchedSkills,
      missingSkills,
      topSharedTerms,
    };
  });

  // Step 9: sort descending by nlpScore, then assign 1-based ranks.
  scored.sort((a, b) => b.nlpScore - a.nlpScore || b.skillMatchPercent - a.skillMatchPercent || a.name.localeCompare(b.name));
  return scored.map((item, i) => ({ rank: i + 1, ...item }));
}

module.exports = {
  tokenize,
  tokenizeRaw,
  stemToken,
  extractBigrams,
  buildTfIdf,
  cosineSimilarity,
  computeCoverage,
  extractSkills,
  computeNlpMatch,
  rankResumes,
  STOPWORDS,
  SKILLS,
};
