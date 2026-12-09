import type { CaseStudy } from '../types.ts';

/**
 * MouseBridge case study (docs/DESIGN_SPEC.md §6.11), rendered at /work/mousebridge/.
 *
 * Every fact comes from the public README and release notes listed in `sources` (read 2026-12-08), except the
 * Stack row, which repeats the owner's own project data (src/data/projects.ts). MouseBridge is published from the
 * owner's releases repository, so the derived lines that say what he built or decided are in the first person;
 * they add no facts. `reviewed` stays false until the owner has checked each line: the build lists the case study
 * and `npm run verify` fails until then.
 *
 * Owner-only, never written for him: `motivation` (why he built it) and `challenges` (what was hard), in his own
 * words (status 'verbatim'). Both stay unset until he supplies them; the build lists them as owner TODOs.
 *
 * Compounds ('16-\u2060character', 'SHA-\u2060256', 'Wi-\u2060Fi', 'go-\u2060to-\u2060screen'): a word joiner (U+2060)
 * follows each hyphen, so a line never breaks inside the compound. Mona Sans has no non-breaking hyphen (U+2011).
 * check-content fails on a letter-hyphen-letter compound without it.
 *
 * Shipping a release: add it at the TOP of `releases` (newest first; check-content enforces the order). The home
 * page's "Latest release" fact and the JSON-LD softwareVersion follow it automatically.
 */
export const mousebridge = {
  slug: 'mousebridge',
  reviewed: false,
  // projects.ts's pitch (MouseBridge's `what`) plus the physical-size clause.
  oneLiner: 'One mouse, keyboard and clipboard for a Windows PC and a Mac, with every screen arranged at its real physical size.',
  // The README's "It is made by one person." (read 2026-12-09). CaseHeader hides the role while it is 'draft'.
  role: { status: 'derived', text: 'Sole developer' },
  // What the public repository shows (read 2026-12-09): its root holds only README.md and SECURITY.md, and the
  // README says the Source code links "contain only this README, not the app"; the builds are release downloads.
  source: { status: 'derived', text: 'Not public. The public repository holds the README, the security policy and the release downloads.' },
  // What Fig. CS-1 (the `seam` plate, src/lib/plates/motifs/seam.ts) draws.
  figCaption: {
    status: 'derived',
    text: 'The desk to scale under a millimeter rule: the ultrawide on its stand, the laptop beside it, and the pointer’s dotted path crossing where their edges meet. Dashed lines above and below that seam are walls.',
  },
  overview: [
    {
      status: 'derived',
      text: 'I built MouseBridge so the pointer crosses between computers the way it crosses between screens. Move it off the edge of one screen and it appears on the other computer, exactly where that screen sits on the desk.',
    },
    {
      status: 'derived',
      text: 'Typing follows the pointer, and text and images copied on one computer can be pasted on the other. It works in both directions: the PC’s mouse can drive the Mac, and the Mac’s trackpad can drive the PC. I publish every release, for Windows and macOS, from my releases repository on GitHub.',
    },
  ],
  // From the README's "Arrange your screens", "Pair your computers" and "Privacy" sections and the 1.3.0 release notes.
  howItWorks: [
    {
      status: 'derived',
      text: 'Each computer runs MouseBridge, and the Arrangement page draws every screen of every connected computer at its real physical size. Drag the tiles until the picture matches the desk: the pointer crosses where two screens touch, at the physically matching point.',
    },
    {
      status: 'derived',
      text: 'Push the pointer through that edge and it continues on the other computer, with the keyboard following it. Each computer chooses how its pointer leaves: across the edges, only while a key is held, or only with shortcuts.',
    },
    {
      status: 'derived',
      text: 'Copy on one computer and paste on the other. Text crosses as text, and screenshots and images up to 32\u00A0MB cross as PNG once both computers run 1.3. Copies that an app marks as private, such as passwords from a password manager, never leave their computer.',
    },
  ],
  facts: [
    // One codebase for both systems: this row also carries what was ADR-03 (see `decisions`).
    { label: 'Stack', value: 'C# · .NET 10 · Avalonia (one codebase for Windows and macOS)' },
    { label: 'Windows', value: 'Windows 10 (1809 or newer) or Windows 11, 64-\u2060bit' },
    { label: 'macOS', value: 'macOS 12 Monterey or newer, Apple silicon or Intel' },
    { label: 'Network', value: 'Same local network; TCP port 24850; discovery announcement about every 2\u00A0s, which can be turned off (computers can then be added by address)' },
    { label: 'Pairing', value: 'Random 16-\u2060character security key in four groups; guessable keys refused' },
    { label: 'Security', value: 'Computers prove they know the key before exchanging input, clipboard or layout; all of it encrypted; clipboard items an app marks as private, such as passwords, never sent' },
    { label: 'Clipboard', value: 'Text; images and screenshots up to 32\u00A0MB as PNG (both computers on 1.3 or newer)' },
    // Same label and wording as the home page's Privacy fact (projects.ts). 'No cloud': the computers talk only over
    // the local network, and the README names the update check as the app's only internet request.
    { label: 'Privacy', value: 'No account · no cloud · no telemetry; it only fetches signed update information from GitHub, about once a day' },
    { label: 'Updates', value: 'Self-\u2060updating since 1.1; signed update manifest and SHA-\u2060256 checksums verified before install; nothing installs until the user chooses “Update now”' },
    { label: 'Cost', value: 'Free; no ads; nothing locked' },
  ],
  decisions: [
    {
      id: 'ADR-01',
      title: 'Lay screens out at real physical size',
      context: 'People pair displays of very different sizes, like a 34-\u2060inch ultrawide beside a 13.3-\u2060inch laptop.',
      decision: 'I lay every screen out at its real physical size on the Arrangement page, and the pointer crosses where two screens touch, at the physically matching point.',
      consequences: 'A screen with an estimated size needs its diagonal typed in. Edges with no neighboring screen act as walls.',
    },
    {
      id: 'ADR-02',
      title: 'Local network only, trust through a shared key',
      context: 'Whoever can send input to a computer can control it, and the computers find each other on an ordinary home or office network.',
      decision: 'I make the computers prove they know the same random 16-\u2060character key before any input, clipboard data or layout is exchanged, and everything is encrypted. There is no account and no cloud relay.',
      consequences: 'Both computers must share a network (guest Wi-\u2060Fi with device isolation won’t work). Discovery announces the computer’s name on the local network, so on untrusted networks I recommend a neutral computer name. “Add a computer by address” covers networks that block discovery.',
    },
    // The single-codebase record (one C# / .NET 10 + Avalonia codebase for Windows and macOS) was removed: its
    // consequence only restated the decision, and the Stack fact now says it. The owner may restore it with the real
    // trade-off of that choice, in his own words; never write one for him.
    {
      id: 'ADR-03',
      title: 'Signed, opt-\u2060in self-\u2060updates',
      context: 'The PC and the Mac should run the same version, and MouseBridge 1.0 had to be downloaded and installed again by hand for every update.',
      decision: 'Once a day the app checks signed update information from my releases repository. I made installing opt-\u2060in: it downloads and installs only after the user chooses “Update now”, verifying the signature and checksum first.',
      consequences: 'The update check is the app’s only internet traffic. On the Mac, Accessibility permission must be switched on again after each update, because the free builds are signed on the Mac itself.',
    },
    {
      id: 'ADR-04',
      title: 'Wake the radio before the pointer arrives (v1.3.1)',
      context: 'Wi-\u2060Fi radios doze, so the first movements after a quiet stretch could stall and then jump.',
      decision: 'I made MouseBridge wake the other computer’s Wi-\u2060Fi as the pointer heads for its edge, and keep it awake while in use and for 30\u00A0s after.',
      consequences: 'A little battery cost on both computers. Only the computer whose mouse is in use needs 1.3.1.',
    },
  ],
  shortcuts: [
    { windows: 'Ctrl+Alt+Shift+Esc', mac: 'Control+Option+Shift+Esc', action: 'Bring the pointer back to the computer whose keyboard you are using' },
    { windows: 'Ctrl+Alt+Shift+L', mac: 'Control+Option+Shift+L', action: 'Lock or unlock the pointer to its computer' },
    { windows: 'Ctrl+Alt+Shift+1…9', mac: 'Control+Option+Shift+1…9', action: 'Move the pointer and keyboard to screen 1–9' },
    { windows: 'Ctrl+Alt+Shift+0', mac: 'Control+Option+Shift+0', action: 'Move to the next computer' },
  ],
  releases: [
    { tag: 'v1.3.1', date: '2026-12-01', summary: 'Wakes the other computer’s Wi-\u2060Fi as the pointer heads for its edge; touchpad-\u2060only Windows laptops recover pointer input' },
    { tag: 'v1.3.0', date: '2026-11-29', summary: 'Screenshots and images on the shared clipboard (up to 32\u00A0MB as PNG); go-\u2060to-\u2060screen shortcuts; choose how the pointer switches; lock screens together' },
    { tag: 'v1.2.0', date: '2026-11-20', summary: 'Choose how each keyboard’s modifier keys act on the other computer; a Mac with its screen saver on can be controlled again' },
    { tag: 'v1.1.1', date: '2026-11-19', summary: 'New window; signed self-\u2060updates; safer pairing; hardened administrator startup on Windows; private clipboard items stay private' },
  ],
  links: [
    { label: 'Latest release', href: 'https://github.com/Audacity01/mousebridge-releases/releases/latest', dest: '(GitHub releases)' },
    { label: 'README', href: 'https://github.com/Audacity01/mousebridge-releases#readme', dest: '(GitHub repository)' },
  ],
  sources: [
    'https://github.com/Audacity01/mousebridge-releases#readme',
    'https://github.com/Audacity01/mousebridge-releases/releases',
  ],
  software: {
    operatingSystem: 'Windows 10 (1809+), Windows 11, macOS 12+',
    applicationCategory: 'UtilitiesApplication',
    downloadUrl: 'https://github.com/Audacity01/mousebridge-releases/releases/latest',
  },
} as const satisfies CaseStudy;
