/**
 * Unit tests for src/lib/seo.ts, the JSON-LD nodes (docs/DESIGN_SPEC.md §4.10). Run with `npm test`
 * (node --test, native type stripping).
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { caseStudies } from '../src/data/case-studies/index.ts';
import { profile } from '../src/data/profile.ts';
import { projects } from '../src/data/projects.ts';
import { site } from '../src/data/site.ts';
import { tools } from '../src/data/skills.ts';
import type { CaseStudy, Project, Tool } from '../src/data/types.ts';
import {
  absoluteUrl, authorLd, canonicalUrl, caseStudyUrl, PERSON_ID, personLd, serializeJsonLd, softwareApplicationLd,
  WEBSITE_ID, websiteLd,
} from '../src/lib/seo.ts';

const all: readonly Project[] = projects;
const flagship = all.find((p) => p.slug === 'mousebridge');
const caseStudy: CaseStudy | undefined = caseStudies.mousebridge;

describe('websiteLd()', () => {
  const node = websiteLd();
  test('is a WebSite with the site id and root url', () => {
    assert.equal(node['@type'], 'WebSite');
    assert.equal(node['@id'], WEBSITE_ID);
    assert.equal(node.url, 'https://audacity01.github.io/');
  });
  test('name is the owner name, matching og:site_name (Head.astro uses profile.name)', () => {
    assert.equal(node.name, profile.name);
    assert.equal(node.name, 'Vaibhav Joshi');
  });
  test('alternateName is the site title', () => {
    assert.equal(node.alternateName, site.title);
  });
  test('author points at the Person node of the same page', () => {
    assert.deepEqual(node.author, { '@id': PERSON_ID });
    assert.equal(personLd()['@id'], PERSON_ID);
  });
});

describe('personLd()', () => {
  const node = personLd();
  test('is the owner, with the résumé headline as jobTitle', () => {
    assert.equal(node['@type'], 'Person');
    assert.equal(node.name, 'Vaibhav Joshi');
    assert.equal(node.jobTitle, profile.role);
    assert.equal(node.jobTitle, 'Senior Software Engineer');
    assert.equal(node.email, `mailto:${profile.email}`);
  });
  test('worksFor the current employer, alumniOf the school (real timeline entries only, no invented URLs)', () => {
    // An EmployeeRole with the record's title for that job: the headline jobTitle is never paired with the employer.
    assert.deepEqual(node.worksFor, [{
      '@type': 'EmployeeRole', roleName: 'Software Engineer', startDate: '2024-04',
      worksFor: { '@type': 'Organization', name: 'Codebia Pvt Ltd' },
    }]);
    assert.notEqual((node.worksFor as readonly { roleName: string }[])[0]?.roleName, node.jobTitle);
    assert.deepEqual(node.alumniOf, [{ '@type': 'EducationalOrganization', name: 'Birla Institute of Applied Sciences' }]);
  });
  test('the address is city level: locality and country, never a street or postal code', () => {
    assert.deepEqual(node.address, { '@type': 'PostalAddress', addressLocality: 'Gurugram', addressCountry: 'IN' });
    assert.doesNotMatch(serializeJsonLd(node), /streetAddress|postalCode|telephone/);
  });
  test('knowsAbout lists the tools used daily or at all, never the ones being explored', () => {
    const known = node.knowsAbout as readonly string[];
    const allTools: readonly Tool[] = tools;   // widened: no tool is 'exploring' today, so the literal type would say never
    assert.deepEqual(known, allTools.filter((t) => t.status === 'daily' || t.status === 'used').map((t) => t.label));
    for (const t of allTools.filter((tool) => tool.status === 'exploring')) assert.ok(!known.includes(t.label), t.label);
    for (const label of ['C#', '.NET', 'Azure Functions', 'Azure AI Search', 'Camunda BPM', 'Azure AI Foundry']) assert.ok(known.includes(label), label);
  });
  test('sameAs lists the public profiles', () => {
    assert.deepEqual(node.sameAs, ['https://github.com/Audacity01', 'https://linkedin.com/in/vaibhav-joshi-363881241']);
  });
});

describe('softwareApplicationLd()', () => {
  assert.ok(flagship, 'projects.ts has a "mousebridge" project');
  assert.ok(caseStudy, 'case-studies/index.ts has a "mousebridge" case study');
  const node = softwareApplicationLd(flagship, caseStudy);

  test('is a SoftwareApplication named after the project', () => {
    assert.equal(node['@context'], 'https://schema.org');
    assert.equal(node['@type'], 'SoftwareApplication');
    assert.equal(node.name, flagship.name);
  });
  test('url is the canonical case-study URL, with its trailing slash', () => {
    assert.equal(node.url, 'https://audacity01.github.io/work/mousebridge/');
    assert.equal(node.url, caseStudyUrl(caseStudy));
    assert.equal(node.url, canonicalUrl(`/work/${caseStudy.slug}`));
  });
  test('description is the one-liner (the page meta description)', () => {
    assert.equal(node.description, caseStudy.oneLiner);
  });
  test('author is a typed, self-contained Person joined to the home page Person by @id', () => {
    const expected = { '@type': 'Person', '@id': PERSON_ID, name: profile.name, url: absoluteUrl('/') };
    assert.deepEqual(node.author, expected);
    assert.deepEqual(authorLd(), expected);
    assert.equal(PERSON_ID, 'https://audacity01.github.io/#person');
    assert.equal(absoluteUrl('/'), 'https://audacity01.github.io/');
  });
  test('softwareVersion is releases[0].tag without the v', () => {
    assert.equal(node.softwareVersion, caseStudy.releases[0]?.tag.replace(/^v/, ''));
  });
  test('the software fields come from the case study, the offer is free', () => {
    assert.equal(node.operatingSystem, caseStudy.software.operatingSystem);
    assert.equal(node.applicationCategory, caseStudy.software.applicationCategory);
    assert.equal(node.downloadUrl, caseStudy.software.downloadUrl);
    assert.deepEqual(node.offers, { '@type': 'Offer', price: '0', priceCurrency: 'USD' });
  });
});

describe('serializeJsonLd()', () => {
  test('escapes < so no string can close the script element', () => {
    const out = serializeJsonLd({ name: '</script><b>' });
    assert.ok(!out.includes('<'));
    assert.deepEqual(JSON.parse(out), { name: '</script><b>' });
  });
});
