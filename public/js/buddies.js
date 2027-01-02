// The study buddies: who they are, what they say and how they are drawn. No page code here, because the server uses
// this too (reminders and the phone widget speak with the same voice).
export const BUDDIES = {
  cinder: { name: 'Cinder', who: 'she/her', trait: 'Playful and cheeky', color: '#ff6a2b', bio: 'Jokes first, flashcards second. Somehow it works.' },
  blaze: { name: 'Blaze', who: 'he/him', trait: 'Loud and proud', color: '#ef3b2d', bio: 'Your biggest fan. Shouts about everything, including commas.' },
  ember: { name: 'Ember', who: 'she/her', trait: 'Warm and gentle', color: '#f0608a', bio: 'Never in a hurry. Thinks you’re doing better than you think.' },
  ash: { name: 'Ash', who: 'they/them', trait: 'Calm and dry', color: '#7d86a8', bio: 'Seen it all, burnt most of it. Quietly on your side.' },
  flint: { name: 'Flint', who: 'he/him', trait: 'Tough but fair', color: '#5f6f86', bio: 'A coach made of rock. Rarely smiles, but it counts when he does.' },
  fiamma: { name: 'Fiamma', who: 'she/her', trait: 'Dramatic star', color: '#8a4bd8', bio: 'Every review is opening night. You’re the lead.' },
};
export const buddyOf = (s) => (Object.hasOwn(BUDDIES, String(s?.buddy)) ? s.buddy : 'cinder');

/* ---- What they say ---- */
const L = {
  cinder: {
    fact: ['Psst. Fun fact from your own cards!', 'Guess what I was reading in your deck?', 'Did you know?', 'I found this one behind the matches.'],
    hi: 'Hi, I’m Cinder! I’m small, I’m on fire, and I’m here to help.', ask: ['Take a guess. I won’t tell anyone.', 'I know this one. Do you?', 'Ooh, a good one.', 'Think first, flip second.'], again: ['Nope! But now you know. That’s the trick.', 'Forgetting is allowed. I checked.', 'That one slipped. We’ll catch it.'],
    repeat: ['This card again? It clearly likes you.', 'Round {n}. You’re wearing it down.', 'Say it out loud this time. Works like magic.'], hard: ['Got there! Sweaty, but there.', 'Hard counts. Hard counts double, really.'], good: ['Yes! Look at you go.', 'Knew you knew it.', 'Smooth.'], easy: ['TOO EASY! Somebody stop you!', 'Didn’t even blink!', 'That card never stood a chance!'],
    streak: 'It’s lit! And by “it” I mean me.', share: 'You told your friends about us? I’m doing the big fireworks!', bye: 'I’ll be right here. Glowing.' },
  blaze: {
    fact: ['KNOWLEDGE BOMB!', 'DID YOU KNOW THIS?! YOU DO!', 'FACT INCOMING!', 'CHAMPIONS KNOW THIS:'],
    hi: 'I’M BLAZE! We are going to learn SO MUCH!', ask: ['YOU’VE GOT THIS ONE!', 'Deep breath. Big brain. GO!', 'Champions guess before they flip!', 'I believe in you LOUDLY!'], again: ['SHAKE IT OFF! Next time it’s yours!', 'That’s just a warm-up rep!', 'Misses make muscles! Brain muscles!'],
    repeat: ['Rep number {n}! THIS is how it sticks!', 'Never give up on a card! NEVER!', 'One more round! You’re so close!'], hard: ['THAT’S GRIT RIGHT THERE!', 'Hard reps are the best reps!'], good: ['YES! That’s what I’m talking about!', 'BOOM! Got it!', 'High five! Mind the flames!'], easy: ['UNSTOPPABLE! ABSOLUTELY UNSTOPPABLE!', 'CROWD GOES WILD! That’s me, I’m the crowd!', 'EASY?! YOU MADE THAT LOOK EASY!'],
    streak: 'STREAK! STREAK! STREAK!', share: 'YOU BROUGHT THE TEAM! FLIP TIME!', bye: 'REST UP, CHAMP!' },
  ember: {
    fact: ['Here’s a little something you learned.', 'I was thinking about this one.', 'Remember this?', 'A small thing worth keeping:'],
    hi: 'Hello, I’m Ember. Get comfy. There’s no rush.', ask: ['Take your time.', 'Whatever comes to mind is a good start.', 'You know more than you think.', 'Breathe in. Now, what was it?'], again: ['That’s all right. We’ll see it again together.', 'You noticed. Noticing is learning.', 'Be kind to yourself. It’ll come.'],
    repeat: ['Still with you. Try picturing it this time.', 'Time number {n}, and you haven’t given up. I love that.', 'Some things need a few visits.'], hard: ['You stayed with it. Well done.', 'That took effort, and you gave it.'], good: ['Lovely. That’s settled in nicely.', 'There it is.', 'I’m so pleased for you.'], easy: ['Oh, that was beautiful! Look how far you’ve come!', 'You knew it by heart!', 'My little flame is dancing for you!'],
    streak: 'Another warm day together. Thank you for coming.', share: 'You shared something you love. Here, have all my hearts.', bye: 'Rest well. I’ll keep the lights on.' },
  ash: {
    fact: ['Unprompted fact.', 'This came to mind. No idea why.', 'You know this, by the way.', 'From the archive:'],
    hi: 'I’m Ash. I’ll be nearby. Not hovering. Just nearby.', ask: ['Hm. This one.', 'Your brain has the file. Give it a second.', 'No pressure. Truly.', 'I’ll wait. I’m good at it.'], again: ['Happens. Statistically, quite a lot.', 'It left. It’ll be back.', 'Noted. Moving on.'],
    repeat: ['We meet again, card.', 'Attempt {n}. Persistence looks good on you.', 'Try linking it to something odd. Odd sticks.'], hard: ['Correct, with visible effort. Respect.', 'You dragged that out of the archive. Nice.'], good: ['Good. Obviously.', 'As expected.', 'That’s a quiet yes from me.'], easy: ['All right. That was genuinely impressive.', 'I nearly raised both eyebrows.', 'Look at me. I’m thrilled. This is my thrilled face.'],
    streak: 'You came back. I had a feeling.', share: 'You told people. Voluntarily. Fine, I’ll put the shades on.', bye: 'See you. Probably tomorrow.' },
  flint: {
    fact: ['Quick drill.', 'Remember this.', 'Know this cold.', 'From your training:'],
    hi: 'Flint. I coach. You study. We get along.', ask: ['Focus.', 'Answer first. Then look.', 'You’ve trained for this.', 'Don’t flip early. I’ll know.'], again: ['Missed. Reset. Go again.', 'Good. Now we know what to work on.', 'Failing fast beats guessing slow.'],
    repeat: ['Attempt {n}. Rock wears down water too, you know.', 'Again. That’s not punishment. That’s practice.', 'Break it into parts. Then lift.'], hard: ['Hard is where it gets built.', 'Heavy lift. Clean finish.'], good: ['Solid.', 'That’s the standard.', 'Good form.'], easy: ['Ha! Now that’s what training looks like!', 'I’m smiling. Remember this day.', 'Textbook! Put it on the wall!'],
    streak: 'You showed up. That’s the whole secret.', share: 'You recruited. That gets the sparks.', bye: 'Dismissed. Same time tomorrow.' },
  fiamma: {
    fact: ['Tonight’s line, darling:', 'A little drama from your deck:', 'The audience adores this one:', 'Listen to this. Goosebumps.'],
    hi: 'Darling, I’m Fiamma. The stage is yours. I’m merely the lighting.', ask: ['The audience holds its breath…', 'And now, your line?', 'Pause. For effect.', 'Give me drama. Give me the answer.'], again: ['A plot twist! We adore those.', 'Every star forgets a line. Take it again.', 'Cut! From the top, darling.'],
    repeat: ['Take {n}! The best scenes need rehearsal.', 'This card is stealing scenes. Show it who’s the star.', 'Once more, with feeling!'], hard: ['What tension! What a finish!', 'You suffered for your art. Magnificent.'], good: ['Bravo!', 'Elegant. Effortless. You.', 'The critics are nodding.'], easy: ['STANDING OVATION! Roses! Throw the roses!', 'Encore! ENCORE!', 'A star! I always said so!'],
    streak: 'Another sold-out night, darling!', share: 'You’ve filled the theatre! Spotlight, please!', bye: 'Exit, stage left. Until tomorrow.' },
};
export const say = (id, kind, n = 0, vars = {}) => { const v = (L[id] || L.cinder)[kind]; const t = Array.isArray(v) ? v[((n % v.length) + v.length) % v.length] : v; return t.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? ''); };

/* ---- How they look. Drawn on a 140 × 150 canvas. ---- */
const DARK = '#2a1420';
const BODY = {
  cinder: { a: '#ff4f2e', b: '#ff9a1f', in: '#ffd257', limb: '#e0431f', cheek: '#ff8a5c', dy: 6,
    shape: '<path class="skin" d="M75 20c5 20 33 33 37 64 3 30-16 52-42 52S25 118 28 89c1-14 9-23 15-33 4 8 7 12 13 14 0-20 5-38 19-50z"/><path class="belly" d="M73 68c3 11 20 17 20 36 0 15-10 25-23 25s-23-10-23-24c0-11 6-16 10-22 2 4 5 6 8 7 0-9 2-16 8-22z"/>', top: '<g transform="translate(97 55) rotate(18)"><path d="M0 0l-13-7v14zM0 0l13-7v14z" fill="#2f7fe0"/><circle r="4" fill="#1c5cb5"/></g>' },
  blaze: { a: '#e02424', b: '#ff7a1c', in: '#ffc04a', limb: '#b81a1a', cheek: '#ff7b4d', dy: 8,
    shape: '<path d="M112 76l19-12-3 13 10 8-22 0z" fill="#dfe6f2"/><path class="skin" d="M70 8c3 21 21 25 27 43 5-5 6-11 4-18 14 13 20 30 18 50-3 31-21 53-49 53S24 114 21 83c-2-20 4-37 18-50-2 7-1 13 4 18 6-18 24-22 27-43z"/><path class="belly" d="M70 66c3 11 24 16 24 38 0 16-10 27-24 27s-24-11-24-27c0-22 21-27 24-38z"/>', top: '<path d="M23 72q47-15 94 0l1 13q-48-14-96 0z" fill="#fff"/><path d="M22.500 76.500q47.500-14.500 95 0l.500 4.500q-48-14-96 0z" fill="#2563c9"/>' },
  ember: { a: '#ff7fa6', b: '#ffb199', in: '#ffe3cf', limb: '#e2587f', cheek: '#ff6f9a', dy: 6,
    shape: '<path class="skin" d="M70 14c10 8 9 16 5 24 28 1 47 21 47 49 0 30-21 49-52 49S18 117 18 87c0-28 19-47 46-49-7-7-4-16 6-24z"/><ellipse class="belly" cx="70" cy="101" rx="30" ry="28"/>', top: '<path d="M27 118q43 20 86 0l4 9q-47 22-94 0z" fill="#25a99a"/><path d="M94 124l14 20-12 2-10-18z" fill="#1c8c80"/>' },
  ash: { a: '#9aa3c4', b: '#c9cfe4', in: '#e8ebf6', limb: '#7a83a6', cheek: '#aab2d2', dy: 6,
    shape: '<path class="skin" d="M27 128C21 92 22 58 50 46c12-6 15-17 6-32 23 1 32 15 27 29 31 10 36 48 30 85-6 10-15 11-21 2-6 10-16 10-22 0-6 10-16 10-22 0-6 9-15 8-21-2z"/><ellipse class="belly" cx="70" cy="99" rx="31" ry="22"/><path d="M40 62q8-9 16-10M97 58q7 7 9 17" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".5"/>', top: '' },
  flint: { a: '#7c8ba5', b: '#a9b7cc', in: '#c6d1e1', limb: '#5f6d85', cheek: '#e7a08a', dy: 8,
    shape: '<path class="tuft" d="M66 12c3 11 17 13 17 27 0 9-7 14-15 14s-14-5-14-13c0-7 4-10 7-14 1 3 3 4 5 4-1-7-2-12 0-18z" fill="#ff8a2b"/><path class="tuft" d="M68 30c1 5 7 6 7 13 0 5-3 8-7 8s-7-3-7-7 3-5 4-8z" fill="#ffd257"/><path class="skin" d="M45 50l44-5 26 22 8 33-15 33-73 3-18-31 7-34z" stroke-linejoin="round" stroke-width="7" stroke="url(#ID)"/><path d="M45 50l44-5-14 20-40 6zM115 67l8 33-22-8z" fill="#fff" opacity=".16"/><path d="M24 105l30 14 54-6-1 20-72 3z" fill="#1d2738" opacity=".14"/>', top: '<path d="M106 84l-5 7 6 4-4 8" fill="none" stroke="#3b4658" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"/>' },
  fiamma: { a: '#7a3bd0', b: '#e25bc0', in: '#ffc4ec', limb: '#642bb3', cheek: '#ff7fd0', dy: 8,
    shape: '<path class="skin" d="M80 6C58 24 91 36 84 56c9-3 14-10 14-19 18 16 25 34 23 53-3 29-22 46-51 46S22 118 20 90c-2-25 18-37 27-58 5 8 6 14 3 22C64 44 58 20 80 6z"/><path class="belly" d="M73 68c2 11 21 16 21 37 0 16-10 26-24 26s-24-10-24-26c0-20 22-24 27-37z"/>', top: '<path id="s" d="M23 101l2.600 5.300 5.800.800-4.200 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800-4.200-4.100 5.800-.800zM117 101l2.600 5.300 5.800.800-4.200 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800-4.200-4.100 5.800-.800z" fill="#ffd23f"/>' },
};
const ARM = { // left arm from (28,100); the right one is the mirror image
  down: 'M28 100q-13 8-9 22', up: 'M28 98q-19-12-14-34', out: 'M28 100q-14 0-21-12', hip: 'M28 100q-17 6-3 18', cheek: 'M28 104q3 12 17 5', fist: 'M28 100q-15-2-11-19' };
const MOOD = { // eyes, mouth, brows, left arm, right arm
  idle: ['open', 'smile', '', 'down', 'down'], wave: ['open', 'grin', '', 'down', 'up'], happy: ['arc', 'smile', '', 'down', 'down'], cheer: ['arc', 'grin', '', 'up', 'up'], party: ['star', 'big', '', 'up', 'up'], share: ['arc', 'big', '', 'up', 'up'], proud: ['arc', 'smile', '', 'hip', 'hip'], hope: ['open', 'soft', 'lift', 'down', 'fist'], think: ['side', 'flat', 'lift', 'down', 'cheek'],
  worried: ['open', 'wave', 'sad', 'cheek', 'cheek'], scared: ['wide', 'oh', 'sad', 'cheek', 'cheek'], sad: ['open', 'frown', 'sad', 'down', 'down'], sleepy: ['shut', 'tiny', '', 'down', 'down'], cold: ['open', 'wave', 'sad', 'cheek', 'cheek'] };
const eye = (id, kind, x) => {
  const line = (d, w = 4) => `<path d="${d}" fill="none" stroke="${DARK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`; const lash = id === 'fiamma' || id === 'ember' ? (x < 70 ? line(`M${x - 6} 84l-4-3M${x - 7} 88l-5-1`, 2.4) : line(`M${x + 6} 84l4-3M${x + 7} 88l5-1`, 2.4)) : '';
  if (kind === 'arc') return line(`M${x - 7} 91q7-9 14 0`) + lash; if (kind === 'shut') return line(`M${x - 7} 88q7 6 14 0`); if (kind === 'star') return `<path d="M${x} 78l3 6.500 7 .800-5.200 4.800 1.500 7-6.300-3.600-6.300 3.600 1.500-7-5.200-4.800 7-.800z" fill="${DARK}"/>`;
  const r = kind === 'wide' ? 7.5 : 5.8; const dx = kind === 'side' ? 2.5 : 0; const dy = kind === 'side' ? -2.5 : 0; const white = kind === 'wide' ? `<circle cx="${x}" cy="89" r="9.500" fill="#fff"/>` : ''; return `${white}<ellipse cx="${x + dx}" cy="${89 + dy}" rx="${kind === 'wide' ? 4.5 : r}" ry="${kind === 'wide' ? 4.5 : r + 0.8}" fill="${DARK}"/><circle cx="${x + dx + 1.9}" cy="${86.4 + dy}" r="1.900" fill="#fff"/>${lash}`;
};
const MOUTH = { smile: 'M61 101q9 8 18 0', soft: 'M63 102q7 5 14 0', flat: 'M64 103h11', frown: 'M61 107q9-8 18 0', wave: 'M60 104q5-5 10 0t10 0', tiny: 'M67 103h7' };
const mouth = (k) => (MOUTH[k] ? `<path d="${MOUTH[k]}" fill="none" stroke="${DARK}" stroke-width="4" stroke-linecap="round"/>` : k === 'oh' ? `<ellipse cx="70" cy="106" rx="5.500" ry="7" fill="${DARK}"/>` : `<path d="M${k === 'big' ? '57 99h26q0 18-13 18t-13-18' : '60 100h20q0 13-10 13t-10-13'}z" fill="${DARK}" stroke="${DARK}" stroke-width="2" stroke-linejoin="round"/><path d="M${k === 'big' ? '63 112q7-6 14 0-3 5-7 5t-7-5' : '65 110q5-4 10 0-2 3-5 3t-5-3'}z" fill="#ff6b7d"/>`);
let made = 0;
/** One buddy in one mood, as SVG text. */
export function buddySvg(id, mood = 'idle', { title = '' } = {}) {
  const b = BODY[id] || BODY.cinder; const [e, m, brow, al, ar] = MOOD[mood] || MOOD.idle; const g = `b${++made}`; const grey = mood === 'cold'; const col = grey ? { a: '#7fb2dd', b: '#c3e0f5', in: '#eaf6fe', limb: '#6799c4', cheek: '#9cc6e8' } : b;
  const arm = (d, side) => `<g class="arm ${side}"${side === 'r' ? ' transform="translate(140 0) scale(-1 1)"' : ''}><path d="${ARM[d]}" fill="none" stroke="${col.limb}" stroke-width="9" stroke-linecap="round"/></g>`;
  const brows = brow === 'sad' ? 'M46 78l11-4M94 78l-11-4' : brow === 'lift' ? 'M47 76q6-4 11-1M93 76q-6-4-11-1' : id === 'flint' && !['arc', 'star', 'shut'].includes(e) ? 'M44 77l15 4M96 77l-15 4' : ''; const thick = id === 'flint' ? 5 : 3.4;
  const glasses = id === 'ash' ? (mood === 'share' ? `<path d="M40 82h60l-3 12q-10 6-20-2l-2-5h-10l-2 5q-10 8-20 2z" fill="#1b2136"/><path d="M47 85l8 0-6 8M83 85l8 0-6 8" stroke="#fff" stroke-width="2" opacity=".5" fill="none"/>` : `<g fill="none" stroke="#39415f" stroke-width="3"><circle cx="53" cy="89" r="12"/><circle cx="87" cy="89" r="12"/><path d="M65 87q5-3 10 0"/></g>`) : '';
  const bits = mood === 'sad' ? '<path class="tear" d="M49 98q-5 8 0 10t4-4z" fill="#58b4f0"/>' : mood === 'scared' ? '<path d="M108 66q-6 9 0 12t5-5z" fill="#58b4f0"/>' : mood === 'sleepy' ? `<g class="zz" fill="${col.limb}" font-family="Verdana,sans-serif" font-weight="700"><text x="104" y="52" font-size="17">z</text><text x="117" y="36" font-size="23">z</text></g>` : mood === 'cold' ? '<g stroke="#5aa6dd" stroke-width="3" stroke-linecap="round"><path d="M118 34v16M111 38l14 8M125 38l-14 8M24 46v12M19 49l10 6M29 49l-10 6"/></g>' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 150" class="bd bd-${id} m-${mood}"${title ? ` role="img" aria-label="${title}"` : ' aria-hidden="true"'}><defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col.a}"/><stop offset="1" stop-color="${col.b}"/></linearGradient></defs><ellipse class="shade" cx="70" cy="145" rx="34" ry="4.500" fill="#16213a" opacity=".12"/><g class="all"><path d="M57 132v10M83 132v10" stroke="${col.limb}" stroke-width="9" stroke-linecap="round"/><g class="body">${b.shape.replaceAll('class="skin"', `class="skin" fill="url(#${g})"`).replaceAll('class="belly"', `class="belly" fill="${col.in}"`).replaceAll('#ID', `#${g}`)}</g>${arm(al, 'l')}${arm(ar, 'r')}<g class="face" transform="translate(0 ${b.dy})"><g fill="${col.cheek}" opacity=".75"><ellipse cx="43" cy="101" rx="6" ry="4"/><ellipse cx="97" cy="101" rx="6" ry="4"/></g><g class="look"><g class="eyes"><g class="e l">${eye(id, e, 53)}</g><g class="e r">${eye(id, e, 87)}</g></g></g>${brows ? `<path d="${brows}" fill="none" stroke="${DARK}" stroke-width="${thick}" stroke-linecap="round"/>` : ''}${glasses}${mouth(m)}</g>${b.top}${bits}</g></svg>`;
}
