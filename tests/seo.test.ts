/**
 * Unit tests for src/lib/seo.ts, the JSON-LD nodes (docs/DESIGN_SPEC.md §4.10). Run with `npm test`
 * (node --test, native type stripping).
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { caseStudies } from '../src/data/case-studies/index.ts';
import { profile } from '../src/data/profile.ts';
import { codePage, codeProjects, projects } from '../src/data/projects.ts';
import { site } from '../src/data/site.ts';
import { tools } from '../src/data/skills.ts';
import { workPage } from '../src/data/work-page.ts';
import type { CaseStudy, CodeProject, Project, Tool } from '../src/data/types.ts';
import {
  absoluteUrl, authorLd, canonicalUrl, caseStudyUrl, CODE_PAGE_PATH, codePageLd, PERSON_ID, personLd, serializeJsonLd,
  softwareApplicationLd, techArticleLd, WEBSITE_ID, websiteLd, WORK_PAGE_PATH,
} from '../src/lib/seo.ts';
import { shownTools, workPageDescription } from '../src/lib/derive.ts';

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
  test('knowsAbout lists the shown tools used daily or at all (never the ones being explored), then the profile concepts', () => {
    const known = node.knowsAbout as readonly string[];
    const allTools: readonly Tool[] = tools;   // widened: no tool is 'exploring' today, so the literal type would say never
    assert.deepEqual(known, [...shownTools().filter((t) => t.status === 'daily' || t.status === 'used').map((t) => t.jsonLdLabel ?? t.label), ...profile.knowsAbout]);
    // A hidden language's tools (JavaScript and React while their one project is held) are not claimed.
    for (const label of ['JavaScript', 'React']) assert.ok(!known.includes(label), label);
    // An abbreviation a reader could take for something else is spelled out.
    assert.ok(known.includes('Model Context Protocol (MCP)'));
    assert.ok(!known.includes('MCP'));
    for (const t of allTools.filter((tool) => tool.status === 'exploring')) assert.ok(!known.includes(t.label), t.label);
    for (const label of ['C#', '.NET', 'Azure Functions', 'Azure Service Bus', 'Camunda 8 (Zeebe)', 'Azure AI Foundry', 'Microservices', 'Distributed tracing']) assert.ok(known.includes(label), label);
    for (const concept of profile.knowsAbout) assert.doesNotMatch(concept, /\u2060/, 'JSON-LD carries no word joiners');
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

describe('techArticleLd() (/work/platform/)', () => {
  const node = techArticleLd();
  test('a TechArticle of the page: its h1 without joiners, the description that names published cases only', () => {
    assert.equal(node['@type'], 'TechArticle');
    assert.equal(node.headline, workPage.title.text.replaceAll('\u2060', ''));
    assert.equal(node.description, workPageDescription());
    assert.equal(node.url, 'https://audacity01.github.io/work/platform/');
    assert.equal(WORK_PAGE_PATH, '/work/platform/');
  });
  test('joined to the site and the owner, with the main services as about and no dates', () => {
    assert.deepEqual(node.isPartOf, { '@id': WEBSITE_ID });
    assert.deepEqual(node.author, authorLd());
    assert.deepEqual((node.about as { name: string }[]).map((a) => a.name), ['Azure Functions', 'Azure App Service', 'Azure Service Bus', 'Azure SQL', 'Camunda 8']);
    assert.ok(!('datePublished' in node) && !('dateModified' in node));
  });
});

describe('codePageLd() (/code/)', () => {
  const node = codePageLd();
  type Item = { '@type': string; position: number; item: Record<string, unknown> };
  const items = (node.mainEntity as { itemListElement: Item[] }).itemListElement;
  test('a CollectionPage of the page: its h1, its meta description, its canonical URL, joined to the site and the owner', () => {
    assert.equal(node['@type'], 'CollectionPage');
    assert.equal(node.name, codePage.title.text);
    assert.equal(node.description, codePage.metaDescription);
    assert.equal(node.url, 'https://audacity01.github.io/code/');
    assert.equal(CODE_PAGE_PATH, '/code/');
    assert.deepEqual(node.isPartOf, { '@id': WEBSITE_ID });
    assert.deepEqual(node.author, authorLd());
    assert.ok(!Object.keys(node).some((k) => /date/i.test(k)));
  });
  test('its mainEntity is an ItemList of every repository, in page order', () => {
    const list = node.mainEntity as { '@type': string; numberOfItems: number };
    assert.equal(list['@type'], 'ItemList');
    assert.equal(list.numberOfItems, codeProjects.length);
    assert.deepEqual(items.map((i) => [i['@type'], i.position, i.item.name]), codeProjects.map((p, n) => ['ListItem', n + 1, p.name]));
  });
  test('each is a SoftwareSourceCode: repository, languages, the SPDX licence URL, its anchor; a version only with a release', () => {
    codeProjects.forEach((p, n) => {
      const item = items[n]!.item;
      assert.equal(item['@type'], 'SoftwareSourceCode');
      assert.equal(item.codeRepository, p.links.repo);
      assert.equal(item.url, `https://audacity01.github.io/code/#${p.slug}`);
      assert.deepEqual(item.programmingLanguage, [...p.languages]);
      assert.equal(item.license, 'https://spdx.org/licenses/MIT.html');
      assert.equal(item.description, p.what.replaceAll('\u2060', ''));
      assert.equal(item.version, 'version' in p && p.version ? p.version.replace(/^v/, '') : undefined);
      assert.deepEqual(item.author, authorLd());
    });
  });
  test('a published package adds its targetProduct: the SoftwareApplication, its version and the package page', () => {
    const byName = new Map(items.map((i) => [i.item.name, i.item]));
    assert.deepEqual(byName.get('DevKit')?.targetProduct, {
      '@type': 'SoftwareApplication',
      name: 'DevKit',
      applicationCategory: 'DeveloperApplication',
      softwareVersion: '1.3.0-rc.1',
      downloadUrl: 'https://www.nuget.org/packages/devkit-cli',
    });
    assert.equal(byName.get('DevKit')?.version, '1.3.0-rc.1');
    assert.equal(byName.get('DevKit')?.codeRepository, 'https://github.com/Audacity01/devkit');
    // downloadUrl is SoftwareApplication's: never on the SoftwareSourceCode itself, and only with a package.
    const code: readonly CodeProject[] = codeProjects;
    for (const p of code) {
      const item = byName.get(p.name)!;
      assert.ok(!('downloadUrl' in item), p.slug);
      assert.equal('targetProduct' in item, Boolean(p.links.package), p.slug);
    }
  });
});

describe('serializeJsonLd()', () => {
  test('escapes < so no string can close the script element', () => {
    const out = serializeJsonLd({ name: '</script><b>' });
    assert.ok(!out.includes('<'));
    assert.deepEqual(JSON.parse(out), { name: '</script><b>' });
  });
});
