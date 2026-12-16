/**
 * server/utils/nlp.test.js
 * Plain Node tests for the classical NLP module (no test framework).
 * Run with: node server/utils/nlp.test.js
 */

const assert = require('assert');
const { extractSkills, computeNlpMatch } = require('./nlp');

function approx(label, actual, expected, tolerance) {
  const ok = Math.abs(actual - expected) <= tolerance;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}: got ${actual}, expected ~${expected} (±${tolerance})`);
  assert(ok, `${label}: got ${actual}, expected ~${expected}`);
}

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}`);
    console.error(err.message);
    process.exitCode = 1;
  }
}

// 1) Identical texts should score very high (near 100).
test('identical texts score near 100', () => {
  const text = `
    Senior Software Engineer with experience in JavaScript, React, Node.js, Express,
    MongoDB, REST API design, Docker, AWS, Git, and CI/CD. Built scalable microservices
    and improved system performance. Strong communication and teamwork skills.
  `;
  const r = computeNlpMatch(text, text);
  assert(r.nlpScore >= 95, `expected >= 95, got ${r.nlpScore}`);
  assert(typeof r.coverageScore === 'number' && r.coverageScore >= 90, `expected coverage >= 90, got ${r.coverageScore}`);
  console.log(`  -> nlpScore=${r.nlpScore}, coverage=${r.coverageScore}, cosine+coverage+skills`);
});

// 2) Unrelated texts should score low.
test('unrelated texts score low', () => {
  const resume = `
    Professional chef with 10 years of experience in French cuisine, pastry baking,
    menu planning, kitchen management, and food safety. Managed a team of cooks.
  `;
  const jd = `
    We are hiring a Machine Learning Engineer with Python, TensorFlow, PyTorch,
    NLP, deep learning, data pipelines, AWS, Docker, and SQL experience.
  `;
  const r = computeNlpMatch(resume, jd);
  assert(r.nlpScore <= 20, `expected <= 20, got ${r.nlpScore}`);
  console.log(`  -> nlpScore=${r.nlpScore}`);
});

// 3) Similar/related texts should land in between.
test('similar texts score in between', () => {
  const resume = `
    Full stack developer with React, JavaScript, Node.js, Express, MongoDB, HTML, CSS,
    Git, REST APIs, and some Docker experience. Built web applications and dashboards.
  `;
  const jd = `
    Looking for a Full Stack Engineer skilled in React, TypeScript, Node.js, Express,
    PostgreSQL, REST API development, Docker, AWS, and CI/CD pipelines.
  `;
  const r = computeNlpMatch(resume, jd);
  assert(r.nlpScore > 20 && r.nlpScore < 95, `expected between 20 and 95, got ${r.nlpScore}`);
  console.log(`  -> nlpScore=${r.nlpScore}, skillMatchPercent=${r.skillMatchPercent}`);
  console.log(`  -> matchedSkills=${r.matchedSkills.join(', ')}`);
  console.log(`  -> missingSkills=${r.missingSkills.join(', ')}`);
});

// 4) Skill extraction maps aliases correctly.
test('extractSkills maps aliases correctly', () => {
  const text = 'Built apps with ReactJS, Node, js, TS, Postgres, mongo, scikit learn, github actions and CI/CD on AWS.';
  const skills = extractSkills(text);
  const required = ['react', 'node.js', 'javascript', 'typescript', 'postgresql', 'mongodb', 'scikit-learn', 'github actions', 'ci/cd', 'aws'];
  for (const s of required) {
    assert(skills.includes(s), `expected skills to include "${s}", got: ${skills.join(', ')}`);
  }
  console.log(`  -> extracted: ${skills.join(', ')}`);
});

// 5) Alias case: "ReactJS" -> "react"
test('ReactJS alias maps to react', () => {
  const skills = extractSkills('Experienced in ReactJS and react.js development');
  assert(skills.includes('react'), `expected react, got: ${skills.join(', ')}`);
});

// 6) Bigram/phrase skills detected
test('multi-word skills detected', () => {
  const skills = extractSkills('Experience with machine learning, REST API, power bi, and problem solving.');
  for (const s of ['machine learning', 'rest api', 'power bi', 'problem solving']) {
    assert(skills.includes(s), `expected "${s}", got: ${skills.join(', ')}`);
  }
  console.log(`  -> extracted: ${skills.join(', ')}`);
});

console.log('\nDone.');
if (process.exitCode) {
  console.log('Some tests failed.');
} else {
  console.log('All tests passed.');
}
