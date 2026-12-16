/**
 * server/utils/rank.test.js
 * Plain Node test for the recruiter ranking function (no test framework).
 * Run with: node server/utils/rank.test.js
 */

const assert = require('assert');
const { rankResumes } = require('./nlp');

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

test('ranks strong > partial > unrelated for a JD', () => {
  const jd = `
    We are hiring a Backend Engineer.
    Required skills: Node.js, Express, MongoDB, REST API, Docker, AWS, Git.
    Experience with JavaScript, SQL, and CI/CD is a plus.
    Responsibilities include building scalable microservices and designing APIs.
  `;

  const resumes = [
    {
      name: 'partial_resume.pdf',
      text: `
        Software developer with experience in JavaScript and Node.js.
        Built small web apps using Express and REST APIs.
        Familiar with Git and basic SQL. Looking to learn Docker and cloud.
      `,
    },
    {
      name: 'strong_resume.pdf',
      text: `
        Backend Engineer with 4 years of experience.
        Built scalable microservices using Node.js, Express, and MongoDB.
        Designed REST API endpoints, deployed with Docker on AWS.
        Used Git, CI/CD pipelines, JavaScript, and SQL in production systems.
      `,
    },
    {
      name: 'unrelated_resume.pdf',
      text: `
        Graphic designer with strong skills in Photoshop, Illustrator, branding,
        typography, and UI mockups. Created marketing materials and social media content.
      `,
    },
  ];

  const ranked = rankResumes(resumes, jd);

  // Basic shape checks
  assert(Array.isArray(ranked), 'ranking should be an array');
  assert.strictEqual(ranked.length, 3, 'should rank all 3 resumes');
  assert.deepStrictEqual(ranked.map((r) => r.rank), [1, 2, 3], 'ranks should be 1..3');

  // Order check: strong first, partial second, unrelated last.
  assert.strictEqual(ranked[0].name, 'strong_resume.pdf', 'strong resume should rank #1');
  assert.strictEqual(ranked[1].name, 'partial_resume.pdf', 'partial resume should rank #2');
  assert.strictEqual(ranked[2].name, 'unrelated_resume.pdf', 'unrelated resume should rank #3');

  // Score sanity checks
  assert(ranked[0].nlpScore > ranked[1].nlpScore, 'strong should score higher than partial');
  assert(ranked[1].nlpScore > ranked[2].nlpScore, 'partial should score higher than unrelated');
  assert(ranked[0].nlpScore >= 50, `strong score should be reasonably high, got ${ranked[0].nlpScore}`);
  assert(ranked[2].nlpScore <= 25, `unrelated score should be low, got ${ranked[2].nlpScore}`);

  // Skill match sanity
  assert(ranked[0].matchedSkills.includes('node.js'), 'strong should match node.js');
  assert(ranked[0].matchedSkills.includes('mongodb'), 'strong should match mongodb');
  assert(ranked[2].missingSkills.length > ranked[0].missingSkills.length, 'unrelated should miss more JD skills');

  console.log('  Ranking:');
  for (const r of ranked) {
    console.log(`  #${r.rank} ${r.name} -> nlpScore=${r.nlpScore}, cosine=${r.cosineScore}, skillMatch=${r.skillMatchPercent}%`);
    console.log(`     matched: ${r.matchedSkills.join(', ')}`);
    console.log(`     missing: ${r.missingSkills.join(', ')}`);
  }
});

test('handles empty inputs safely', () => {
  const ranked = rankResumes([], 'some jd');
  assert.deepStrictEqual(ranked, []);
  const ranked2 = rankResumes([{ name: 'a.pdf', text: 'react node' }], '');
  assert.strictEqual(ranked2.length, 1);
  assert.strictEqual(ranked2[0].rank, 1);
});

console.log('\nDone.');
if (process.exitCode) console.log('Some tests failed.');
else console.log('All tests passed.');
