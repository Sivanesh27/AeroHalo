/**
 * AeroHalo knowledge base.
 * Used three ways:
 *   1. as grounding context for the LLM (llm/LLM.gguf via the server),
 *   2. as an offline answer engine when no LLM is reachable,
 *   3. to explain live telemetry in plain language.
 */
import { FAULTS, WARNINGS, CONTROL, TARGETS } from './constants.js';

export const KNOWLEDGE = [
  { id: 'what', title: 'What is AeroHalo?',
    k: ['what', 'aerohalo', 'project', 'idea', 'about', 'overview', 'summary', 'bladeless'],
    a: 'AeroHalo is a ceiling-mounted air mover with no exposed blades. A hidden, shrouded impeller pushes air out of a thin 4 mm ring-shaped slit. The jet sticks to the ceiling (Coanda effect), pulls room air along with it and circulates the whole room. Six steerable zones and five sensors let it aim air, avoid drafts on people and shut itself down safely if something goes wrong.' },
  { id: 'how', title: 'How does it work, step by step?',
    k: ['how', 'work', 'works', 'steps', 'process', 'flow', 'path'],
    a: '1) Room air enters the finger-safe grille and pre-filter in the centre. 2) A backward-curved centrifugal impeller (230 mm, 11 blades, ~1500 rpm, BLDC motor) pressurises it. 3) A plenum with 24 guide vanes evens the pressure all round. 4) Air leaves a 4 mm annular slit split into 6 zones as a fast thin jet (~10 m/s). 5) The jet hugs the halo plate and ceiling (Coanda effect) and drags room air with it. 6) An ESP32 reads 5 sensors every 100 ms and sets speed, zone angles and safety trips.' },
  { id: 'coanda', title: 'What is the Coanda effect?',
    k: ['coanda', 'stick', 'ceiling', 'jet', 'cling', 'hug', 'entrain', 'entrainment'],
    a: 'A fast jet flowing next to a curved or flat surface tends to stick to it. AeroHalo uses this so its jet runs along the ceiling instead of blasting straight down. As the jet travels it pulls surrounding still air with it (entrainment), so the air actually moving in the room is several times more than what passes through the slit. Our model estimates about 5x by the time the jet reaches the wall; it will be measured.' },
  { id: 'safety', title: 'Why is it safer than a ceiling fan?',
    k: ['safe', 'safety', 'finger', 'children', 'kids', 'contact', 'blade', 'injury', 'grille'],
    a: 'There are no reachable moving parts. The grille holes are 9.4 mm, smaller than the 12.5 mm IEC test finger; the slit is only 4 mm; the impeller is fully shrouded. On top of that, sensors stop the fan on imbalance, loose mounting, overheating, stall, over-current and sensor failure. The unit runs on 24 V DC with a fuse, thermal cut-off and an M8 anchor plus steel safety cable rated 5x its weight.' },
  { id: 'zones', title: 'What are the 6 steerable zones?',
    k: ['zone', 'zones', 'steer', 'steering', 'vane', 'vanes', 'servo', 'direction', 'occupancy', 'person', 'people', 'draft'],
    a: 'The ring slit is split into six 60-degree sectors, each with its own servo vane. A vane can deflect its jet downward (+ angles, up to 40 deg) to reach people faster, or partly close over the slit (- angles) to slow that zone. The mmWave sensor finds people; in "avoid" mode (default, from the deck) the zone above a person is throttled for a draft-free spot (good for sleeping or patients); in "focus" mode that zone is aimed toward them.' },
  { id: 'sensors', title: 'Which sensors are used?',
    k: ['sensor', 'sensors', 'sht31', 'ina219', 'mpu6050', 'ntc', 'mmwave', 'ld2450', 'radar', 'temperature', 'humidity', 'current', 'vibration'],
    a: 'SHT31 room temperature and humidity (auto speed); LD2450 24 GHz mmWave radar (people positions for zone steering); INA219 motor bus voltage/current (blocked intake, stall, power); MPU6050 accelerometer (vibration, imbalance, loose mount); NTC thermistor on the motor (derate at 70 C, stop at 85 C). Plus the BLDC driver tachometer for real rpm.' },
  { id: 'faults', title: 'What does it do when something goes wrong?',
    k: ['fault', 'faults', 'trip', 'protection', 'shutdown', 'stop', 'stopped', 'slow', 'slowed', 'error', 'blocked', 'overheat', 'imbalance', 'loose', 'stall'],
    a: `Current above ${CONTROL.I_BLOCK_RATIO}x nominal for ${CONTROL.I_BLOCK_HOLD_S} s (or airflow it can no longer hold) -> ramp down and flag "intake blocked". Vibration above ${CONTROL.VIB_TRIP} mm/s -> stop (imbalance). Big vibration or a tilt change -> stop (loose mount). Motor above ${CONTROL.T_DERATE_C} C -> derate to 70 %, above ${CONTROL.T_STOP_C} C -> stop. Motor powered but not turning -> stop (stall). Any safety sensor not answering -> safe stop with an amber light.` },
  { id: 'power', title: 'How much power does it use?',
    k: ['power', 'watt', 'watts', 'energy', 'electricity', 'efficiency', 'consumption', 'service value', 'bill'],
    a: 'Design estimate: about 39 W on the 24 V bus, 43 W at the wall, at 1500 rpm with a 4 mm slit (formula: P = 0.5 x rho x K x A x V^3 / eta, K = 3, eta = 0.33). The target is at most 45 W. A 5-star BLDC ceiling fan uses 28-35 W and an old induction fan 70-75 W. Bladeless designs are known to be less efficient per unit of air; AeroHalo competes on safety, cleanability and control, and treats power as something to measure, not assume.' },
  { id: 'compare', title: 'How does it compare with a normal ceiling fan?',
    k: ['compare', 'comparison', 'versus', 'vs', 'better', 'conventional', 'normal', 'reference', 'bldc'],
    a: 'A 1200 mm BLDC fan blows a strong column of air downward (often 1.5-3 m/s right underneath, much less in corners). AeroHalo spreads a gentler, more even circulation (the model predicts around 0.24-0.30 m/s across the room at 1.1 m height, with low variation). It wins on safety (no reachable blades), cleaning (wipe a smooth shell, swap a filter), vibration monitoring and zoning; it loses on raw airflow per watt. The test plan measures both fans in the same room on the same 25-point grid.' },
  { id: 'comfort', title: 'What air speed is comfortable?',
    k: ['comfort', 'ashrae', 'air speed', 'cool', 'cooling', 'feel', 'm/s', 'thermal'],
    a: 'ASHRAE 55 credits a cooling effect for air speed above 0.2 m/s, and allows up to 0.8 m/s without occupant control. AeroHalo targets 0.2-0.8 m/s at 1.1 m (seated head height): a mean of at least 0.30 m/s and 80 % of the 25 grid points above 0.2 m/s. Roughly, 0.5 m/s feels about 1.3 C cooler.' },
  { id: 'noise', title: 'Is it noisy?',
    k: ['noise', 'loud', 'quiet', 'sound', 'db', 'decibel', 'whistle'],
    a: 'Target is 45 dB(A) or lower at 1 m below the unit. Risks are slit whistle and impeller blade-pass tone (about 275 Hz at 1500 rpm). Countermeasures: 24 guide vanes, a smooth rounded lip, a speed cap of 1900 rpm. The simulator shows an estimate (~38 dB(A) at the design point) that the sound-level meter will replace.' },
  { id: 'cleaning', title: 'How do you clean it?',
    k: ['clean', 'cleaning', 'dust', 'filter', 'maintenance', 'upkeep', 'service'],
    a: 'Wipe the smooth shell and halo plate; pull out and wash or swap the pre-filter. There are no blades to collect dust. The fan watches its own motor current: as the filter loads, current creeps up and it shows "clean the filter soon"; if the intake is blocked it slows down and flags it.' },
  { id: 'cost', title: 'How much does the prototype cost?',
    k: ['cost', 'price', 'budget', 'rupees', 'inr', 'bom', 'expensive', 'cheap'],
    a: 'About Rs 20,000 for one alpha prototype (Rs 20,141 incl. 10 % contingency): printed shells and plenum Rs 6,000, impeller 1,200, 24 V BLDC motor 2,200, driver 1,200, 24 V 5 A PSU 1,100, six servos 1,320, ESP32 650, five sensors 1,790, protection 450, filter and mesh 400, mount and safety cable 1,300, wiring 700. At scale: moulded shells, one integrated driver board, possibly 3 servos instead of 6.' },
  { id: 'specs', title: 'Key specifications',
    k: ['spec', 'specs', 'size', 'dimension', 'weight', 'mass', 'rpm', 'diameter', 'gap', 'slit', 'impeller', 'motor'],
    a: 'Housing 600 mm dia x 130 mm; halo plate 760 mm; impeller 230 mm, 11 backward-curved blades, ~1500 rpm; 24 V BLDC outrunner 80-100 W class; slit 4 mm (3-5 mm shims), 1.78 m open length, 6 zones; jet 10 m/s, 0.071 m3/s, 0.85 N momentum; ~4.8 kg; PETG/ASA printed shells, steel bracket; M8 anchor + steel cable.' },
  { id: 'install', title: 'How is it installed?',
    k: ['install', 'installation', 'mount', 'mounting', 'ceiling', 'anchor', 'hang', 'bracket'],
    a: 'A steel bracket bolts to the ceiling with an M8 anchor; a separate steel safety cable rated 5x the unit weight is clipped to the slab. The halo plate sits flush with the ceiling. Mains goes only to an enclosed, earthed 24 V supply; everything in the unit is low-voltage DC. The vibration sensor also watches for the mount loosening.' },
  { id: 'connect', title: 'How do I connect to the hardware?',
    k: ['connect', 'connection', 'wifi', 'wi-fi', 'bluetooth', 'ble', 'network', 'cloud', 'pair', 'pairing', 'app', 'phone'],
    a: 'Three ways, all using the same messages: (1) Cloud - the fan connects out to the AeroHalo server, so you can control it from any device on any network using its Device ID and pairing key. (2) Bluetooth - Chrome/Edge on Android, Windows, Mac or ChromeOS can connect directly with no network. (3) Local Wi-Fi - open http://aerohalo.local or the fan IP on the same network. On first power-up the fan creates a Wi-Fi hotspot "AeroHalo-Setup" where you pick any Wi-Fi network and enter the cloud server address.' },
  { id: 'simulation', title: 'How accurate is the simulation?',
    k: ['simulation', 'simulator', 'model', 'accurate', 'accuracy', 'cfd', 'real', 'estimate'],
    a: 'The simulator uses the deck sizing equations for the fan (tip speed, pressure coefficient 0.9, loss factor K = 3, efficiency 0.33), a first-order thermal model, and a reduced-order wall-jet model for room air speed. It runs the exact same control and safety logic as the ESP32 firmware. All numbers are pre-build estimates; CFD (k-omega SST, 60-degree sector) and bench tests will replace them, and the model constants are kept in one file for calibration.' },
  { id: 'testing', title: 'How will it be tested?',
    k: ['test', 'testing', 'validation', 'measure', 'anemometer', 'grid', 'benchmark', 'targets'],
    a: `Same 3 x 3 x 2.7 m room, same instruments for both fans. 25 points at 0.1, 0.6 and 1.1 m, 60 s each, three speeds. Targets: mean >= ${TARGETS.MEAN_SPEED_MIN} m/s and 80 % >= 0.2 m/s at 1.1 m; CV <= ${TARGETS.CV_MAX}; noise <= ${TARGETS.NOISE_MAX_DBA} dB(A); power <= ${TARGETS.POWER_MAX_W} W; vibration <= ${TARGETS.VIBRATION_MAX_MMS} mm/s; touchable surfaces <= 45 C after 2 h; mass <= 5 kg, depth <= 150 mm; finger, 5x pull and fault-injection tests all pass. The Test Bench tab records these and computes the pass/fail.` },
  { id: 'risks', title: 'What are the biggest risks?',
    k: ['risk', 'risks', 'weakness', 'limitation', 'problem', 'challenge', 'cons', 'disadvantage'],
    a: 'Occupied-zone air speed may fall below 0.2 m/s in a 3 m room; power may exceed 45 W if losses are above K = 3; slit whistle or jet noise above 45 dB(A); printed PETG may creep near the motor. Each has a test and a fallback: gap shims, guide vanes and lip finish, speed cap, ASA or metal inserts near the motor.' },
  { id: 'hardware', title: 'What hardware do I need to build it?',
    k: ['hardware', 'build', 'components', 'parts', 'esp32', 'wiring', 'pins', 'driver', 'assemble', 'make'],
    a: 'ESP32 DevKit, 24 V BLDC outrunner + driver with PWM speed input and FG tacho output, 24 V 5 A supply, 6 MG90S/SG90 servos with a 5 V 3 A buck converter, SHT31, INA219, MPU6050, 10k NTC, HLK-LD2450 radar, WS2812 LED ring, fuse, thermal cut-off, logic MOSFET kill switch, printed shells/impeller/plenum. See docs/HARDWARE_BUILD_GUIDE.md for wiring, pinout and step-by-step bring-up.' },
  { id: 'llm', title: 'What is this assistant?',
    k: ['assistant', 'ai', 'llm', 'chatbot', 'mistral', 'you', 'model', 'trained'],
    a: 'I am the AeroHalo assistant. A small intent model trained on AeroHalo questions (training/train-assistant.mjs) works out what you are asking, and I answer from the project facts and the live fan data, so I work on the free hosted server and even offline in your browser. When the team runs the local Mistral-7B model (llm/LLM.gguf), the server uses it for free-form answers. Ask me how AeroHalo works, why the fan just did something, the cost, the tests, or how to build and connect the hardware.' },
  { id: 'cfd', title: 'CFD and structural analysis plan',
    k: ['cfd', 'simulation plan', 'turbulence', 'mesh', 'k-omega', 'sst', 'y+', 'structural', 'cae', 'modal', 'frequency', 'stress', 'ansys', 'fea'],
    a: 'CFD: steady RANS with the k-omega SST turbulence model on a 60-degree periodic sector, at least 8 cells across the 4 mm slit, y+ near 1 on the Coanda wall, and mesh refinement until results change by less than 3 %. Structural CAE: static load of 5x the unit weight on the bracket and halo plate; modal analysis so the first natural frequency stays above 50 Hz (running speed is 25 Hz, blade pass 275 Hz); printed PETG is derated for creep near the motor.' },
  { id: 'schedule', title: 'Project schedule (14 weeks)',
    k: ['schedule', 'timeline', 'weeks', 'week', 'plan', 'gantt', 'deliverable', 'deliverables', 'phase', 'phases', 'when', 'deadline'],
    a: 'A 14-week plan in four phases. Define and concept (weeks 1-5): product requirement document, benchmarking report, concept architecture, industrial design renders. Design and analysis (weeks 4-8): 3D CAD packaging, airflow path design, CFD report, structural CAE report, motor and impeller selection. Build (weeks 7-11): DFM/DFA report, prototype drawings, alpha prototype build. Test and close-out (weeks 11-14): test report, design refinement report, final CAD, BOM, drawings and assembly instructions.' },
  { id: 'team', title: 'Who made AeroHalo?',
    k: ['team', 'who', 'members', 'college', 'srec', 'techgium', 'competition', 'pid', 'students', 'made', 'designed'],
    a: 'AeroHalo is by Sivaneshakumar K S, Shanjay Kumar K G, Gomathi S and Karishma Diana S of Sri Ramakrishna Engineering College, Coimbatore, Tamil Nadu, for the 10th edition of TECHgium (L&T Technology Services), PID TG0900717. The challenge: a safe bladeless ceiling air mover.' },
  { id: 'deploy', title: 'How is the app hosted?',
    k: ['deploy', 'host', 'hosting', 'render', 'vercel', 'uptimerobot', 'github', 'server', 'website', 'online', 'localhost', 'npm', 'run locally'],
    a: 'The code is on GitHub. Render runs the Node server (cloud relay for the fans, shared demo device, assistant API) and can also serve the web app; Vercel serves the web app from the web/ folder on a fast CDN; UptimeRobot pings /api/health every 5 minutes so the free Render server does not fall asleep. Locally: npm install, then npm start, and open http://localhost:8080. Full steps are in docs/DEPLOYMENT.md.' },
  { id: 'live_status', title: 'What is the fan doing right now?', k: ['now', 'current', 'status', 'live', 'right now'], a: '' },
  { id: 'greeting', title: 'Hello', k: ['hi', 'hello', 'hey'],
    a: 'Hello! I am the AeroHalo assistant. Ask me how the bladeless fan works, why it is safer, what it is doing right now, or how to build and connect the hardware.' },
  { id: 'thanks', title: 'You are welcome', k: ['thanks', 'thank'],
    a: 'Happy to help! Anything else about AeroHalo: the airflow, safety, zones, testing or the hardware?' },
  { id: 'out_of_scope', title: 'Outside my topic', k: [],
    a: 'I only know about AeroHalo, the bladeless ceiling airflow system. Try asking how it works, why it is safe, how much power it uses, or why the fan just slowed down.' },
];

const STOP = new Set('the a an is it of to in and or for on with does do how what why when which who me my i you your can are be this that there their at by as from about'.split(' '));
const tokens = (s) => s.toLowerCase().replace(/[^a-z0-9./ -]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w));

export function searchKnowledge(question, n = 3) {
  const q = tokens(question);
  const ql = question.toLowerCase();
  const scored = KNOWLEDGE.map((e) => {
    let s = 0;
    for (const k of e.k) {
      if (k.includes(' ') ? ql.includes(k) : q.includes(k)) s += 3;
      else if (k.length >= 4 && q.some((w) => w.length >= 4 && (w.startsWith(k) || k.startsWith(w)))) s += 2;
    }
    for (const w of q) if (w.length > 3 && (e.title.toLowerCase().includes(w) || e.a.toLowerCase().includes(w))) s += 1;
    return { e, s };
  }).sort((a, b) => b.s - a.s);
  return scored.filter((x) => x.s > 0).slice(0, n).map((x) => x.e);
}

/** Plain-language explanation of what the fan is doing right now. */
export function explainTelemetry(t) {
  if (!t) return 'No device is connected yet.';
  const parts = [];
  const src = t.sim ? 'the simulated fan' : 'your AeroHalo hardware';
  if (!t.power || t.status === 'OFF') parts.push(`Right now ${src} is switched off.`);
  else parts.push(`Right now ${src} is ${t.status.toLowerCase().replace('_', ' ')} in ${t.mode} mode at ${t.rpm} rpm, giving an estimated ${t.jet} m/s jet and drawing about ${t.wallW ?? '?'} W from the wall.`);
  if (t.roomC != null) parts.push(`The room is ${t.roomC} C at ${t.rh} % humidity; the motor is at ${t.motorC} C.`);
  for (const f of t.faults || []) if (FAULTS[f]) parts.push(`Fault - ${FAULTS[f].title}: ${FAULTS[f].plain}`);
  for (const w of t.warns || []) if (WARNINGS[w]) parts.push(`Note - ${WARNINGS[w].title}: ${WARNINGS[w].plain}`);
  const occ = (t.occ || []).map((o, i) => (o ? i + 1 : null)).filter(Boolean);
  if (occ.length) parts.push(`People detected under zone ${occ.join(', ')}; steering is "${t.steer}", so ${t.steer === 'avoid' ? 'those zones are throttled to avoid a draft' : t.steer === 'focus' ? 'those zones are aimed toward the people' : 'zones are not adjusted'}.`);
  return parts.join(' ');
}

export function offlineAnswer(question, telemetry) {
  const ql = question.toLowerCase();
  const live = /(now|current|status|right now|why|happening|doing|state|fault|warning|light|led|stopp|slow)/.test(ql);
  const hits = searchKnowledge(question, 2);
  let out = '';
  if (live && telemetry) out += explainTelemetry(telemetry) + '\n\n';
  if (hits.length) out += hits.map((h) => `**${h.title}**\n${h.a}`).join('\n\n');
  if (!out) out = 'I can explain how AeroHalo works, its safety features, zones, sensors, power, cost, testing, or how to build and connect the hardware. Try: "How does it work?" or "Why did the fan slow down?"';
  return out.trim();
}

export function systemPrompt(telemetry, question) {
  const ctx = searchKnowledge(question, 4).map((e) => `- ${e.title}: ${e.a}`).join('\n');
  return [
    'You are the AeroHalo assistant for a student engineering team (TECHgium POC round).',
    'AeroHalo is an intelligent bladeless ceiling airflow system. Answer clearly and briefly in plain language a non-technical person understands; use numbers from the facts below; never invent specifications. If unsure, say it will be measured in testing.',
    'Facts:', ctx || KNOWLEDGE.slice(0, 4).map((e) => `- ${e.title}: ${e.a}`).join('\n'),
    'Live device state: ' + explainTelemetry(telemetry),
  ].join('\n');
}
