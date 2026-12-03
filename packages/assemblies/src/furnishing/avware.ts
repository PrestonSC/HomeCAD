import type { Model } from './appliances';
import { shade } from './kit';

type V = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): V => ({ x, y, z });
const CONE = '#1a1a1c';

/**
 * Speakers and sound gear. Front is +y, the wall side -y, the floor at z = 0 (in-wall and ceiling ones are flush with their surface).
 * `kind`: `bookshelf`, `tower` (a floor-standing three-way), `center`, `sub` (a cube with a down-firing or front driver),
 * `inwall` (a flush rectangular grille with a frame), `inceiling` (a round grille; the ceiling is the top, z = h), `outdoor` (a rock
 * or a post-mounted weatherproof), `satellite` (a small cube on a bracket), `atmos` (an up-firing module on top of a speaker),
 * `pendant` (a hanging globe), `wall` (an on-wall surround), `stand` (a bookshelf speaker on a stand), `receiver` (an AV amp), `amp`
 * (a rack amplifier). `wood=1` gives a wood veneer cabinet; otherwise black.
 */
export const speakerWare: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'bookshelf';
  const cab = a['wood'] === '1' ? '#6a4a30' : '#1d1d1f';
  const cabCls = a['wood'] === '1' ? 'wood' : 'satin';
  const front = d / 2;
  const driver = (role: string, x: number, z: number, r: number, y = front): void => {
    k.discY(`${role}-surround`, 'rubber', '#2a2a2c', x, z, r, y, y + 3, 20);
    k.discY(`${role}-cone`, 'matte', CONE, x, z, r * 0.8, y + 3, y + 5, 20);
    k.discY(`${role}-cap`, 'metal', '#555a60', x, z, r * 0.25, y + 5, y + 8, 12);
  };
  if (kind === 'tower') {
    k.box('cabinet', cabCls, cab, -w / 2, -d / 2, h * 0.04, w / 2, front, h);
    k.box('plinth', 'metal', '#2a2a2a', -w * 0.6, -d * 0.6, 0, w * 0.6, d * 0.6, h * 0.04);
    driver('tweeter', 0, h * 0.86, w * 0.1);
    driver('mid', 0, h * 0.7, w * 0.2);
    driver('woofer-a', 0, h * 0.45, w * 0.3);
    driver('woofer-b', 0, h * 0.2, w * 0.3);
    return;
  }
  if (kind === 'center') {
    k.box('cabinet', cabCls, cab, -w / 2, -d / 2, 0, w / 2, front, h);
    for (const s of [-1, 1]) driver(`woofer/${s}`, s * w * 0.3, h * 0.5, h * 0.36);
    driver('tweeter', 0, h * 0.5, h * 0.14);
    for (const s of [-1, 1])
      k.box(
        `foot/${s}`,
        'rubber',
        '#111111',
        s * w * 0.4 - 15,
        -front + 20,
        -4,
        s * w * 0.4 + 15,
        front - 20,
        0,
      );
    return;
  }
  if (kind === 'sub') {
    k.box('cabinet', cabCls, cab, -w / 2, -d / 2, 10, w / 2, front, h);
    driver('driver', 0, h * 0.55, Math.min(w, h) * 0.38);
    k.box('port', 'rubber', '#111111', w * 0.15, front, 25, w * 0.4, front + 3, 60);
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        k.box(
          `foot/${sx}${sy}`,
          'rubber',
          '#111111',
          sx * w * 0.38 - 12,
          sy * d * 0.38 - 12,
          0,
          sx * w * 0.38 + 12,
          sy * d * 0.38 + 12,
          10,
        );
    return;
  }
  if (kind === 'inwall') {
    k.box('frame', 'satin', '#e8e6e0', -w / 2, -d / 2, 0, w / 2, front, h);
    k.box('grille', 'screen', '#d8d6d0', -w / 2 + 14, front, 14, w / 2 - 14, front + 3, h - 14);
    k.box(
      'tweeter',
      'metal',
      '#8a8a86',
      -w * 0.1,
      front + 3,
      h * 0.78,
      w * 0.1,
      front + 4,
      h * 0.9,
    );
    return;
  }
  if (kind === 'inceiling') {
    const r = w / 2;
    k.disc('flange', 'satin', '#eeece6', 0, 0, r, h - 6, h, 28);
    k.disc('grille', 'screen', '#dcdad4', 0, 0, r * 0.88, h - 10, h - 6, 28);
    k.disc('can', 'metal', '#3a3a3c', 0, 0, r * 0.78, 0, h - 10, 24);
    return;
  }
  if (kind === 'outdoor') {
    if (a['style'] === 'rock') {
      k.disc('rock', 'stone', '#8a8478', 0, 0, w * 0.5, 0, h * 0.5, 12);
      k.disc('rock-top', 'stone', '#7a7468', 0, 0, w * 0.34, h * 0.5, h * 0.85, 10);
      k.disc('rock-cap', 'stone', '#9a9488', -w * 0.05, 0, w * 0.2, h * 0.85, h, 8);
      return;
    }
    k.box('cabinet', 'satin', '#2c2e30', -w / 2, -d / 2, 0, w / 2, front, h);
    driver('woofer', 0, h * 0.35, w * 0.3);
    driver('tweeter', 0, h * 0.78, w * 0.12);
    k.box('bracket', 'metal', '#555555', -20, -front - 30, h * 0.4, 20, -front, h * 0.6);
    return;
  }
  if (kind === 'satellite') {
    k.box('cabinet', cabCls, cab, -w / 2, -d / 2, h * 0.2, w / 2, front, h);
    driver('driver', 0, h * 0.62, w * 0.3);
    k.box(
      'bracket',
      'metal',
      '#555555',
      -w * 0.15,
      -front - 24,
      h * 0.3,
      w * 0.15,
      -front,
      h * 0.7,
    );
    k.box('arm', 'metal', '#555555', -w * 0.1, -front, h * 0.4, w * 0.1, -front + 10, h * 0.6);
    return;
  }
  if (kind === 'atmos') {
    k.box('base', cabCls, cab, -w / 2, -d / 2, 0, w / 2, front, h * 0.5);
    k.box('top', cabCls, shade(cab, 1.3), -w * 0.42, -d * 0.42, h * 0.5, w * 0.42, d * 0.42, h);
    k.disc('up-driver', 'matte', CONE, 0, 0, w * 0.26, h * 0.98, h, 18);
    driver('front', 0, h * 0.26, w * 0.28);
    return;
  }
  if (kind === 'pendant') {
    k.tube('cord', 'rubber', '#222222', v(0, 0, h), v(0, 0, h * 0.78), 3, 6);
    k.disc('canopy', 'metal', '#888888', 0, 0, 30, h - 14, h, 12);
    k.disc('globe', 'satin', cab, 0, 0, w / 2, 0, h * 0.78, 20);
    k.disc('globe-low', 'satin', shade(cab, 1.2), 0, 0, w * 0.34, 0, h * 0.2, 16);
    return;
  }
  if (kind === 'receiver' || kind === 'amp') {
    k.box('chassis', 'satin', '#1a1a1c', -w / 2, -d / 2, 0, w / 2, front, h);
    k.box('panel', 'metal', '#2a2a2c', -w / 2 + 6, front, 8, w / 2 - 6, front + 4, h - 8);
    k.box(
      'display',
      'screen',
      '#0b1a14',
      -w * 0.3,
      front + 4,
      h * 0.55,
      w * 0.1,
      front + 5,
      h * 0.8,
    );
    for (const x of [w * 0.22, w * 0.38])
      k.disc('knob', 'metal', '#9a9ca0', x, front + 4, h * 0.2, h * 0.3, h * 0.7, 14);
    for (const sx of [-1, 1])
      k.box(
        `foot/${sx}`,
        'rubber',
        '#111111',
        sx * w * 0.4 - 16,
        -front + 16,
        -4,
        sx * w * 0.4 + 16,
        front - 16,
        0,
      );
    return;
  }
  if (kind === 'stand') {
    k.box('cabinet', cabCls, cab, -w / 2, -d / 2, h * 0.56, w / 2, front, h);
    driver('woofer', 0, h * 0.8, w * 0.26);
    driver('tweeter', 0, h * 0.92, w * 0.08);
    k.disc('base', 'metal', '#2a2a2a', 0, 0, w * 0.5, 0, 12, 16);
    k.disc('pole', 'metal', '#2a2a2a', 0, 0, 22, 12, h * 0.56, 10);
    return;
  }
  if (kind === 'wall') {
    k.box('cabinet', cabCls, cab, -w / 2, -d / 2, 0, w / 2, front, h);
    driver('woofer', 0, h * 0.35, w * 0.3);
    driver('tweeter', 0, h * 0.75, w * 0.12);
    return;
  }
  // bookshelf
  k.box('cabinet', cabCls, cab, -w / 2, -d / 2, 0, w / 2, front, h);
  driver('woofer', 0, h * 0.32, w * 0.3);
  driver('tweeter', 0, h * 0.76, w * 0.1);
  k.box('port', 'rubber', '#111111', w * 0.25, front, h * 0.1, w * 0.4, front + 2, h * 0.2);
};

/**
 * Picture gear for a theatre. `kind`: `projector` (a body with a lens and vents; `mount=ceiling` hangs it from a pole and plate, the
 * ceiling at z = h; otherwise it sits on a shelf), `ust` (an ultra-short-throw box), `screen` (a fixed-frame or electric roll-down
 * projection screen: width w, height h, hung on the wall; `style=frame` draws a velvet-wrapped frame, `roll` a case and a white drop),
 * `tvstand` is not here (see furniture).
 */
export const videoWare: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'projector';
  void c;
  if (kind === 'screen') {
    if (a['style'] === 'roll') {
      k.box('case', 'satin', '#e8e8e4', -w / 2, -d / 2, h - 90, w / 2, d / 2, h);
      k.box(
        'drop',
        'matte',
        '#f4f4f0',
        -w / 2 + 20,
        -d / 2 + 6,
        h * 0.1,
        w / 2 - 20,
        -d / 2 + 9,
        h - 90,
      );
      k.box(
        'bar',
        'metal',
        '#888888',
        -w / 2 + 20,
        -d / 2,
        h * 0.08,
        w / 2 - 20,
        -d / 2 + 14,
        h * 0.1,
      );
      return;
    }
    k.box('frame', 'fabric', '#16161a', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.box('surface', 'matte', '#f0f0ec', -w / 2 + 70, d / 2, 70, w / 2 - 70, d / 2 + 2, h - 70);
    k.box('glint', 'matte', '#fafaf6', -w / 2 + 70, d / 2 + 2, 70, -w * 0.1, d / 2 + 3, h - 70);
    return;
  }
  const ceiling = a['mount'] === 'ceiling';
  const z0 = ceiling ? h * 0.3 : 0;
  const zt = ceiling ? h * 0.3 + (h * 0.7 - 80) : h;
  k.box('body', 'satin', '#e8e8e6', -w / 2, -d / 2, z0, w / 2, d / 2, Math.min(zt, z0 + h * 0.7));
  k.discY(
    'lens-barrel',
    'metal',
    '#2a2a2c',
    -w * 0.12,
    z0 + h * 0.3,
    h * 0.2,
    d / 2,
    d / 2 + 24,
    18,
  );
  k.discY(
    'lens',
    'glass',
    '#223344',
    -w * 0.12,
    z0 + h * 0.3,
    h * 0.14,
    d / 2 + 24,
    d / 2 + 27,
    18,
  );
  for (let i = 0; i < 5; i++)
    k.box(
      `vent/${i}`,
      'rubber',
      '#555555',
      w * 0.2,
      -d / 2 + 20 + i * 12,
      z0 + h * 0.72 - 6,
      w * 0.42,
      -d / 2 + 26 + i * 12,
      z0 + h * 0.7 + 2,
    );
  if (ceiling) {
    k.disc('pole', 'metal', '#888888', 0, 0, 20, z0 + h * 0.7, h - 12, 10);
    k.box('plate', 'metal', '#888888', -w * 0.3, -d * 0.3, h - 12, w * 0.3, d * 0.3, h);
    k.box(
      'arm',
      'metal',
      '#777777',
      -w * 0.2,
      -d * 0.2,
      z0 + h * 0.7,
      w * 0.2,
      d * 0.2,
      z0 + h * 0.7 + 14,
    );
  } else
    for (const sx of [-1, 1])
      k.box(
        `foot/${sx}`,
        'rubber',
        '#222222',
        sx * w * 0.38 - 14,
        -d * 0.4,
        -4,
        sx * w * 0.38 + 14,
        d * 0.4,
        0,
      );
};

/**
 * Power protection and a little network. `kind`: `strip` (a six-outlet surge strip with a switch and a cord), `tower` (a tall
 * surge tower), `ups` (a battery backup with a display), `wallsurge` (a plug-in surge tap), `rack` (a rack power conditioner), `wholehouse`
 * (a service-entrance surge protector: a small box with lights).
 */
export const surgeWare: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'strip';
  void c;
  const lamp = (x: number, z: number, y: number): void => {
    k.disc('led', 'gloss', '#3cc86a', x, y, 4, z, z + 3, 6);
  };
  if (kind === 'strip') {
    k.box('body', 'satin', '#f0f0ec', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    for (let i = 0; i < 6; i++)
      k.box(
        `outlet/${i}`,
        'rubber',
        '#222222',
        -w / 2 + 40 + i * ((w - 140) / 6),
        d / 2,
        h * 0.3,
        -w / 2 + 40 + i * ((w - 140) / 6) + 22,
        d / 2 + 1,
        h * 0.7,
      );
    k.box('switch', 'gloss', '#d03a2a', w / 2 - 70, d / 2, h * 0.3, w / 2 - 35, d / 2 + 4, h * 0.7);
    lamp(w / 2 - 20, h * 0.3, d / 2);
    k.tube('cord', 'rubber', '#f0f0ec', v(-w / 2, 0, h / 2), v(-w / 2 - 20, 0, h / 2), 5, 6);
    return;
  }
  if (kind === 'tower') {
    k.box('body', 'satin', '#1e1e20', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    for (let i = 0; i < 8; i++)
      k.box(
        `outlet/${i}`,
        'rubber',
        '#333333',
        -w * 0.3,
        d / 2,
        h * 0.1 + i * (h * 0.1),
        w * 0.3,
        d / 2 + 1,
        h * 0.1 + i * (h * 0.1) + h * 0.06,
      );
    lamp(0, h * 0.94, d / 2);
    return;
  }
  if (kind === 'ups') {
    k.box('body', 'satin', '#1c1c1e', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.box('display', 'screen', '#0b1a14', -w * 0.25, d / 2, h * 0.55, w * 0.1, d / 2 + 1, h * 0.8);
    k.disc('button', 'gloss', '#2a2a2c', w * 0.3, d / 2, 12, h * 0.4, h * 0.6, 10);
    for (let i = 0; i < 4; i++)
      k.box(
        `vent/${i}`,
        'rubber',
        '#444444',
        -w * 0.4,
        d / 2,
        h * 0.1 + i * 6,
        w * 0.4,
        d / 2 + 1,
        h * 0.1 + i * 6 + 2,
      );
    return;
  }
  if (kind === 'wallsurge') {
    k.box('body', 'satin', '#f0f0ec', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    for (let i = 0; i < 3; i++)
      k.box(
        `outlet/${i}`,
        'rubber',
        '#222222',
        -w / 2 + 10 + i * (w / 3),
        d / 2,
        h * 0.3,
        -w / 2 + 10 + i * (w / 3) + 18,
        d / 2 + 1,
        h * 0.7,
      );
    lamp(w * 0.38, h * 0.86, d / 2);
    return;
  }
  if (kind === 'rack') {
    k.box('chassis', 'satin', '#1a1a1c', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    for (let i = 0; i < 8; i++)
      k.box(
        `outlet/${i}`,
        'rubber',
        '#333333',
        -w * 0.4 + i * (w * 0.1),
        d / 2,
        h * 0.3,
        -w * 0.4 + i * (w * 0.1) + 24,
        d / 2 + 1,
        h * 0.7,
      );
    k.box('display', 'screen', '#0b1a14', w * 0.3, d / 2, h * 0.3, w * 0.45, d / 2 + 1, h * 0.7);
    return;
  }
  // whole house
  k.box('box', 'satin', '#d8d8d4', -w / 2, -d / 2, 0, w / 2, d / 2, h);
  k.box('face', 'matte', '#c8c8c4', -w / 2 + 6, d / 2, 6, w / 2 - 6, d / 2 + 2, h - 6);
  for (let i = 0; i < 3; i++) lamp(-w * 0.2 + i * (w * 0.2), h * 0.6, d / 2 + 2);
};
