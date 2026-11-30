/**
 * Training data for the AeroHalo assistant intent model.
 * Each intent maps to an answer in web/js/core/knowledge-base.js (same id).
 * `seeds` are hand-written questions; train-assistant.mjs augments them
 * (synonyms, prefixes, typos, word drops) to build the training set.
 * The held-out evaluation questions live in test-set.js and are NOT used for training.
 */
export const INTENTS = {
  what: [
    'what is aerohalo', 'what is this project', 'tell me about aerohalo', 'what does this device do', 'give me an overview',
    'what is a bladeless ceiling fan', 'explain the project in simple words', 'what problem does aerohalo solve', 'summary of the idea',
    'what is this thing on the ceiling', 'what are you building', 'describe your product', 'what is the main idea', 'why did you make aerohalo',
    'what is special about this fan', 'introduce aerohalo', 'what is the concept', 'elevator pitch', 'what is an intelligent bladeless airflow system',
  ],
  how: [
    'how does it work', 'how does aerohalo work', 'explain the working principle', 'what are the steps of operation', 'how does air flow through the unit',
    'walk me through how air moves', 'how is air pushed without blades', 'what happens inside the fan', 'working of the system', 'how does air come out',
    'step by step operation', 'what is the air path', 'how does a bladeless fan blow air', 'how is the air moved', 'principle of operation',
    'where does the air enter and leave', 'how does the air get pressurised', 'how do the parts work together',
  ],
  coanda: [
    'what is the coanda effect', 'explain coanda', 'why does the air stick to the ceiling', 'what is entrainment', 'how does the jet pull room air',
    'why does the jet hug the ceiling', 'how is air multiplied', 'what does the halo plate do', 'how does a small jet move a whole room',
    'what is a wall jet', 'air multiplier effect', 'why is the outlet curved', 'how does it move more air than it blows', 'coanda surface meaning',
    'what is induced airflow',
  ],
  safety: [
    'why is it safer than a ceiling fan', 'is it safe for children', 'can fingers get hurt', 'is it safe', 'what makes it safe', 'can a child touch the blades',
    'are there any exposed moving parts', 'what is the test finger', 'why is the grille hole 9.4 mm', 'is it safe in a hospital', 'safe for low ceilings',
    'can it injure someone', 'is it safer than a normal fan', 'safety advantages', 'what if someone raises their hand', 'contact protection',
    'can someone get hit by the blades', 'how safe is the slit',
  ],
  zones: [
    'what are the six zones', 'how does zone steering work', 'what are the vanes for', 'can it direct air to a person', 'what is avoid mode',
    'what is focus mode', 'how does it avoid drafts', 'can it point air at me', 'what does each servo do', 'how does it follow people',
    'can it stop blowing on a sleeping baby', 'how many zones', 'what is a steerable zone', 'can it aim the air', 'draft free mode',
    'what happens when a person is under a zone', 'how are the vane angles chosen', 'why throttle a zone',
  ],
  sensors: [
    'what sensors are used', 'which sensors does it have', 'what is the sht31 for', 'what does the ina219 measure', 'why use an mpu6050',
    'what is the mmwave radar for', 'how does it detect people', 'how does it measure motor temperature', 'list of sensors', 'what is the ld2450',
    'how does it know the room temperature', 'what does the ntc do', 'how does it sense vibration', 'how many sensors', 'what does the esp32 read',
    'how is current measured',
  ],
  faults: [
    'what happens if something goes wrong', 'what are the safety trips', 'when does it shut down', 'what if the filter is blocked',
    'what happens if the motor overheats', 'what if the impeller is unbalanced', 'what if the mount becomes loose', 'what if a sensor fails',
    'what is a stall', 'fault protection list', 'how does it protect itself', 'what is derating', 'what are the fault codes', 'when does it stop itself',
    'what is the vibration limit', 'at what temperature does it stop', 'what does intake blocked mean', 'what does safe stop mean',
    'why would the fan slow down', 'why does it stop automatically',
  ],
  power: [
    'how much power does it use', 'power consumption', 'how many watts', 'is it energy efficient', 'electricity usage', 'what is the input power',
    'will it increase my electricity bill', 'how efficient is it', 'what is the service value', 'power compared to bldc fan', 'how is power calculated',
    'what is the power formula', 'energy usage per hour', 'is 45 watts a lot', 'what is the efficiency', 'how much current does the motor draw',
  ],
  compare: [
    'how does it compare to a normal ceiling fan', 'aerohalo vs ceiling fan', 'is it better than a bldc fan', 'difference from a regular fan',
    'compare with conventional fan', 'which is better', 'what are the advantages over a normal fan', 'does it give more air than a fan',
    'how is it different from dyson', 'comparison with existing products', 'pros and cons', 'what are the disadvantages', 'why not just use a normal fan',
    'how does it compare to exhale fans', 'benchmark against reference fan',
  ],
  comfort: [
    'what air speed is comfortable', 'what is ashrae 55', 'will i feel cool', 'how cool will the room feel', 'what is the comfort range',
    'is 0.2 m/s enough', 'how much cooler does it feel', 'what is elevated air speed', 'thermal comfort', 'will it cool the room',
    'does it reduce temperature', 'what speed do people feel', 'what is the cooling effect',
  ],
  noise: [
    'is it noisy', 'how loud is it', 'noise level', 'will it whistle', 'how many decibels', 'is it quiet', 'can i sleep with it on',
    'what is the blade pass frequency', 'how do you reduce noise', 'sound level target', 'does the slit make noise',
  ],
  cleaning: [
    'how do i clean it', 'does it collect dust', 'how to maintain it', 'how often to clean the filter', 'maintenance required', 'how to wash the filter',
    'what upkeep does it need', 'is it easy to clean', 'can i remove the filter', 'how do i know when to clean the filter', 'dust problem',
  ],
  cost: [
    'how much does it cost', 'what is the price', 'prototype cost', 'budget', 'cost breakdown', 'how many rupees', 'is it expensive',
    'bill of materials cost', 'how can the cost be reduced', 'cost at scale', 'what is the most expensive part', 'total cost of the prototype',
  ],
  specs: [
    'what are the specifications', 'how big is it', 'how heavy is it', 'what is the diameter', 'what is the slit gap', 'how many blades does the impeller have',
    'what motor is used', 'what rpm', 'what material is it made of', 'dimensions', 'weight of the unit', 'what is the jet speed', 'impeller size',
    'how deep is the housing', 'what is the airflow rate', 'technical specs', 'what voltage does the motor use', 'size of the halo plate',
  ],
  install: [
    'how is it installed', 'how do you mount it', 'what if it falls', 'how is it fixed to the ceiling', 'installation process', 'is it hard to install',
    'what is the safety cable', 'what anchor is used', 'can i install it myself', 'how strong is the mount', 'does it need an electrician',
    'how is mains power handled',
  ],
  connect: [
    'how do i connect to the fan', 'how to connect my phone', 'can i control it with bluetooth', 'how to connect over wifi', 'how does the cloud connection work',
    'what is the pairing key', 'where do i find the device id', 'can i control it from anywhere', 'connect hardware to the app', 'how to set up wifi',
    'which network does it need', 'does it work without internet', 'how to switch from simulation to hardware', 'how to pair the device',
    'can i use it on iphone', 'local wifi connection', 'the fan is not connecting',
  ],
  simulation: [
    'how accurate is the simulation', 'is the simulation real', 'what model is used in the simulation', 'is this cfd', 'how was the simulation made',
    'are these numbers measured', 'what does the simulator compute', 'can i trust these values', 'how is room air speed calculated',
    'what equations are used', 'is the 3d view real data', 'how is the airflow modelled',
  ],
  testing: [
    'how will you test it', 'what is the test plan', 'how will you measure air speed', 'what are the targets', 'validation plan', 'what instruments are used',
    'what is the 25 point grid', 'how do you compare it with the reference fan', 'pass fail criteria', 'what will you measure', 'testing procedure',
    'how will safety be tested', 'what is the test room size',
  ],
  risks: [
    'what are the risks', 'what could go wrong with the design', 'what are the limitations', 'biggest challenges', 'weak points of the design',
    'what if it does not give enough air', 'what are the open risks', 'what if power is too high', 'why might it fail', 'known problems',
    'what are the assumptions',
  ],
  hardware: [
    'what parts do i need to build it', 'how do i build the hardware', 'which components are required', 'what is the wiring', 'esp32 pin connections',
    'how to assemble the prototype', 'what motor driver should i use', 'bill of materials', 'how to wire the sensors', 'what power supply is needed',
    'how to flash the firmware', 'which libraries does the firmware need', 'how to balance the impeller', 'build guide', 'circuit diagram',
  ],
  cfd: [
    'what is the cfd plan', 'how will you do cfd', 'which turbulence model', 'mesh size for the slit', 'structural analysis plan', 'what is the structural cae',
    'modal analysis', 'what is y plus', 'k omega sst', 'how will you check the mount strength', 'natural frequency of the housing', 'what software for cfd',
  ],
  schedule: [
    'what is the timeline', 'project schedule', 'how many weeks', 'implementation plan', 'when will the prototype be ready', 'what are the deliverables',
    'gantt chart', 'what happens in week 1', 'when is testing', 'project phases', 'list of deliverables',
  ],
  team: [
    'who made this', 'who are the team members', 'which college', 'who built aerohalo', 'team details', 'what is your team', 'who is the team lead',
    'which competition is this for', 'what is techgium', 'what is the pid number', 'where are you from',
  ],
  deploy: [
    'how is the app hosted', 'how to deploy', 'how to put it on render', 'how to deploy on vercel', 'what is uptimerobot for', 'how to run it locally',
    'how to start the server', 'where is the code', 'github repository', 'why does the server sleep', 'how do i host the website',
  ],
  llm: [
    'who are you', 'what are you', 'are you an ai', 'how do you answer', 'which model are you', 'are you chatgpt', 'how were you trained', 'what can you do',
    'how does this assistant work', 'is this a language model', 'what can i ask you', 'help',
  ],
  live_status: [
    'what is the fan doing now', 'current status', 'is the fan running', 'what is the current speed', 'what is the room temperature now',
    'what is the motor temperature now', 'how much power is it using right now', 'show me the status', 'is everything ok', 'what mode is it in',
    'how fast is it spinning', 'is anyone in the room', 'what is the led colour', 'live data', 'current readings', 'is it on',
    'why did it stop', 'why did the fan slow down', 'why is the light red', 'why is the light amber', 'why is it blinking', 'what is wrong right now',
    'any faults now', 'why is it not running',
  ],
  greeting: ['hi', 'hello', 'hey', 'good morning', 'good evening', 'hello there', 'hi assistant', 'hey aerohalo', 'namaste', 'yo', 'good afternoon'],
  thanks: ['thanks', 'thank you', 'great thanks', 'ok thanks', 'thank you so much', 'awesome', 'nice', 'cool', 'got it', 'that helps', 'perfect', 'okay'],
  out_of_scope: [
    'what is the weather today', 'tell me a joke', 'who won the cricket match', 'write me a poem', 'what is the capital of france', 'play some music',
    'how to cook rice', 'what is bitcoin price', 'book a cab', 'what is the meaning of life', 'translate this to hindi', 'who is the prime minister',
    'recommend a movie', 'solve this math problem 2x plus 3', 'what time is it', 'how to lose weight', 'tell me about football', 'order pizza',
  ],
};

/** Synonym groups used for augmentation (any word in a group can replace another). */
export const SYNONYMS = [
  ['aerohalo', 'the fan', 'this fan', 'the device', 'the unit', 'it', 'your fan', 'the system', 'the product'],
  ['ceiling fan', 'normal fan', 'regular fan', 'conventional fan', 'bladed fan', 'traditional fan'],
  ['how does', 'how do', 'how will', 'how can'],
  ['what is', 'whats', 'what s', 'tell me', 'explain'],
  ['air', 'airflow', 'breeze', 'wind'],
  ['build', 'make', 'construct', 'assemble'],
  ['use', 'consume', 'draw'],
  ['cost', 'price'],
  ['safe', 'secure'],
  ['clean', 'wash', 'maintain'],
  ['connect', 'link', 'pair'],
  ['motor', 'bldc motor'],
  ['stop', 'shut down', 'turn off', 'switch off', 'trip'],
  ['weight', 'mass', 'how heavy'],
  ['watts', 'wattage', 'power', 'electricity'],
  ['noise', 'sound', 'decibels', 'db'],
  ['mount', 'hang', 'fix', 'attach'],
  ['ceiling', 'roof'],
  ['humidity', 'moisture'],
  ['limitations', 'weaknesses', 'drawbacks', 'risks'],
  ['assistant', 'chatbot', 'bot', 'ai'],
  ['size', 'dimensions', 'how wide', 'how big'],
  ['people', 'person', 'someone', 'occupants'],
];

export const PREFIXES = ['', '', '', 'can you tell me ', 'please explain ', 'i want to know ', 'quick question ', 'hey ', 'could you say ', 'tell me ', 'explain '];
export const SUFFIXES = ['', '', '', '?', ' please', ' exactly', ' in simple terms', ' for a layman', '??'];
