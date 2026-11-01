// What in Yasmine's small mind corresponds to what in the training of a real model, and how far. One row per thing, each stating
// the kind of correspondence, so that nothing is left to be assumed (scripts/build_mapping_doc.mjs writes docs/mapping.md from
// this file; scripts/test_mapping.mjs checks it against the rows she writes and checks some rows on a real SGD run).
//
// Kinds of correspondence (type):
//   H  homologous: the same operation or arithmetic, only smaller or simpler. Can be checked by running both.
//   F  functional analogue: it does the same job in the learning, by another mechanism. Say what is the same and what is not.
//   A  artistic: a correspondence we chose, for expression. No mechanism is claimed. It must come with the visual or sound it is drawn as.
//   X  no counterpart: it exists only in Yasmine, or (listed under GAPS) only in real training.
// Evidence: 'literature' = a paper found for it (by search, abstract level only, the paper still to be read; see refs),
//   'textbook' = standard machine learning, not looked up here, 'proposal' = ours, with nothing behind it yet.
// tested: 'toy' = checked on a toy SGD run in test_mapping, 'log' = on a real training log (data/real, test_trainlog), 'code' = by a unit test of her mind, joined with + when more than one; null = not checked.
// log: what the real training log showed, for the rows tested on it.
// columns: the columns of her rows (rows.csv) where it can be read.
// visual: where the thing is drawn or heard in the artwork (always an artistic choice; the real counterpart does not depend on it).

export const TYPES = { H: 'homologous', F: 'functional analogue', A: 'artistic', X: 'no counterpart' };
export const EVIDENCE = ['literature', 'textbook', 'proposal'];

export const MAPPING = [
  // ---- the stream and the step
  { id: 'step', yasmine: 'one window: ten seconds of her time, one update of the mind', columns: ['id', 't'], real: 'one optimizer step on a batch of size 1 (online learning); 27000 windows are 27000 steps, a "day" is 8640', type: 'H',
    same: 'one update per input, in order, no epochs', differs: 'no mini-batches, no repeated passes over the data; the data are her route, which is not stationary', evidence: 'textbook', tested: null, visual: 'the frame rate of the film: one window is one frame' },
  { id: 'stream', yasmine: 'the input x: 10 simulated sensory features and a 32-number vector of the facts she has been told about the place', columns: ['luminance_mean', 'loudness_rel', 'told'], real: 'a training example: features and a text embedding', type: 'F',
    same: 'a vector per step, partly from a signal and partly from text', differs: 'the senses are simulated from the map; the text vector is a hash of words, not a learned embedding', evidence: 'proposal', tested: null, visual: null },
  { id: 'drift', yasmine: 'her route: the places change as she walks, and with them the statistics of x', columns: ['place', 'dist_home_m'], real: 'a non-stationary data stream (concept drift, distribution shift)', type: 'H',
    same: 'the input distribution changes during learning', differs: 'the changes are geographical and she partly chooses them (hunger sends her)', evidence: 'textbook', tested: 'toy+log', visual: 'the place name appearing and changing' },

  // ---- the learner
  { id: 'pred_loss', yasmine: 'predErr: how far the normalised-LMS predictor was from the next sensory features (web/learn.js Predictor)', columns: ['pred_err'], real: 'a self-supervised next-step prediction loss (next token, next frame), squared error', type: 'H',
    same: 'predict the next input from the last, error as loss, online gradient-like update (NLMS)', differs: 'linear, 10 features, step size 0.3; not a deep network', evidence: 'textbook', tested: 'code', visual: null },
  { id: 'quant_loss', yasmine: 'quant: distance from the input to the nearest concept', columns: ['quant'], real: 'vector-quantisation distortion (the distance to the nearest codebook vector)', type: 'H',
    same: 'a codebook of prototypes pulled towards the data, error = distance to the winner', differs: 'competitive learning with a growing graph, no gradient through a network', evidence: 'literature', refs: ['Fritzke 1995 (growing neural gas)'], tested: 'code', visual: null },
  { id: 'loss', yasmine: 'err: the root mean square of predErr and quant', columns: ['surprise'], real: 'the total training loss, a combination of two terms', type: 'H',
    same: 'a scalar per step that the rest of the system watches', differs: 'it is not minimised by a gradient: the two parts are learned by their own rules', evidence: 'textbook', tested: 'code', visual: null },
  { id: 'prototypes', yasmine: 'concepts: 42-number prototypes in a graph (300 at most), linked when they win together', columns: ['nodes'], real: 'the learned representation: a codebook, or the units of a growing network', type: 'F',
    same: 'what has been learned is kept as prototypes of the data', differs: 'a few hundred prototypes, not millions of weights; meaning is statistical and named afterwards by where she was', evidence: 'literature', refs: ['Fritzke 1995', 'Parisi et al. 2019 (self-organising networks in lifelong learning)'], tested: null, visual: 'the dots of the matrix canvas; links are the lines' },
  { id: 'capacity_growth', yasmine: 'a new concept is inserted every 15 windows, between the most erring concept and its most erring neighbour, up to a cap', columns: ['nodes'], real: 'growing the model where it fits worst; a fixed capacity limit', type: 'F',
    same: 'capacity is added where the error is, and is bounded', differs: 'whole units appear; no architecture search', evidence: 'literature', refs: ['Fritzke 1995'], tested: 'code', visual: 'a new dot lighting up' },
  { id: 'seeds', yasmine: 'the same seed starts the same way; two runs of the same condition drift apart on the live map', columns: [], real: 'random seeds, and the variance between runs with different seeds', type: 'H',
    same: 'results are read over several seeds; a repeat of a condition measures the noise', differs: 'most of the noise comes from the live map data, not from initialisation', evidence: 'textbook', tested: null, visual: null },

  // ---- the loss as feeling (the old appraisal)
  { id: 'progress', yasmine: 'progress: (slow average of err - fast average) / slow average; pleasure P_old = tanh(3 x progress)', columns: ['progress', 'P_old'], real: 'the slope of the smoothed training loss (two moving averages, as on a training dashboard)', type: 'H',
    same: 'the sign and size of how fast the loss is falling', differs: 'two exponential averages (5 and 33 steps), a tanh; the feeling is a reading of the loss, not a part of training', evidence: 'literature', refs: ['Schmidhuber 2010 (fun = learning progress)', 'Joffily & Coricelli 2013 (valence = minus the rate of change of free energy)', 'Oudeyer & Kaplan 2007'], tested: 'toy+log', visual: 'the slow brightening of the picture while she is learning', log: 'On a real network (a 64-64-10 MLP on noisy digits, scripts/real_training/train_mlp.py) the loss jumps when new digits arrive at step 2000: old pleasure -1.0 and arousal 0.84; it falls fast while it learns the new digits, and is near 0 on the plateaus.' },
  { id: 'loss_spike', yasmine: 'arousal A_old: the z-score of err against its running mean and variance', columns: ['A_old'], real: 'a loss-spike or anomaly detector on the training curve', type: 'H',
    same: 'how unusual this step\'s loss is against its recent history', differs: 'tanh of half the z-score', evidence: 'textbook', tested: 'toy+log', visual: 'a flash on the frame', log: 'On the real network the old arousal correlates with the gradient norm at 0.42: a spike in the loss comes with a spike in the gradient, but the two are not the same thing.' },
  { id: 'confidence', yasmine: 'dominance D_old: how far the fast average of err is below its long mean', columns: ['D_old'], real: 'whether the current loss is under its running average (a crude confidence)', type: 'F',
    same: 'the sign says whether she is doing better than usual', differs: 'dominance is a name from affect theory; training has no such quantity', evidence: 'proposal', tested: null, visual: null },
  { id: 'train_vs_val', yasmine: 'her feelings are read from the loss she is given; given the training loss they cannot see overfitting', columns: [], real: 'the training loss against the validation loss: overfitting is the gap between them', type: 'F',
    same: 'the same laws run on either loss; the validation loss gives the unease that the training loss hides', differs: 'Yasmine has no held-out data: this row exists only when her laws are run on a real log (web/trainlog.js)', evidence: 'proposal', tested: 'log',
    log: 'Steps 500-1900 of the real log: the training loss falls to 0.01 while the validation loss doubles (3.97 to 7.66); the pleasure read from the training loss is +0.19, read from the validation loss -0.04. A feeling taken from the training loss alone is blind to overfitting.', visual: null },
  { id: 'plateau', yasmine: 'progress near 0 for a long time', columns: ['progress'], real: 'a loss plateau', type: 'H',
    same: 'no further improvement', differs: 'boredom is our word for it (Schmidhuber: once mastered it stops being rewarding)', evidence: 'literature', refs: ['Schmidhuber 2010'], tested: 'toy+log', visual: 'the picture settling to grey' },

  // ---- memory
  { id: 'habituation', yasmine: 'hab = 1 / (1 + habit x heat): what she meets again and again teaches less', columns: [], real: 'a learning rate that shrinks with repeated exposure of the same unit (as in AdaGrad)', type: 'F',
    same: 'frequently updated units are updated less', differs: 'per concept, driven by a decaying count of hits, not by accumulated squared gradients', evidence: 'textbook', tested: 'code', visual: null },
  { id: 'strength_decay', yasmine: 'strength S falls with time, more slowly for what has been reinforced; below pruneBelow a concept is forgotten', columns: ['strength', 'forgot'], real: 'eviction from a bounded memory (a replay buffer, a cache), or pruning of low-importance units', type: 'F',
    same: 'memory is bounded and what is least kept goes', differs: 'designed forgetting, not catastrophic forgetting; a real network does not decay unit by unit', evidence: 'literature', refs: ['Anderson & Schooler 1991 (power-law forgetting; she decays exponentially per concept)'], tested: 'code', visual: 'dots dissolving, one by one' },
  { id: 'interference', yasmine: 'the winning concept moves towards each input; recall rebuilds it towards the cue', columns: [], real: 'catastrophic forgetting: new data overwrite what the same parameters held', type: 'F',
    same: 'a prototype used for new things stops being what it was', differs: 'local to one prototype; not a shared weight matrix', evidence: 'literature', refs: ['Parisi et al. 2019 (continual learning review)'], tested: null, visual: 'a dot sliding away from where it was' },
  { id: 'importance', yasmine: 'reinforcement reinf (and the emotional tag) slows a concept\'s forgetting', columns: ['strength'], real: 'protecting the parameters that matter (importance-weighted regularisation, as in EWC)', type: 'F',
    same: 'what is important is kept from decaying', differs: 'importance is a count of meetings and of felt strength, not a Fisher information', evidence: 'textbook', tested: 'code', visual: null },
  { id: 'recall_temperature', yasmine: 'recall picks among the top 12 by softmax(score / temperature); hunger raises the temperature', columns: ['recalls', 'rumination'], real: 'softmax sampling temperature (as in decoding)', type: 'H',
    same: 'the same formula: higher temperature, flatter choice, more variety', differs: 'over 12 stored concepts, not a vocabulary', evidence: 'textbook', tested: 'code', visual: 'the ghosts that come back: many and unsteady when she is hungry' },
  { id: 'replay', yasmine: 'dreaming: recall a concept, imagine a point between it and a neighbour, learn from it a little', columns: ['recalls'], real: 'replay: experience replay and, because what is replayed is generated from the concepts, generative / pseudo-rehearsal replay', type: 'F',
    same: 'stored structure is replayed into the learner while no new data arrive', differs: 'it does not replay the stored facts themselves (the fast, episodic store) into the slow one, as complementary-learning-systems theory describes', evidence: 'literature', refs: ['Kumaran, Hassabis & McClelland 2016'], tested: 'code', visual: 'the picture turning inwards: a few concepts brightening in turn' },
  { id: 'priority', yasmine: 'recall scores concepts by similarity x emotional tag x heat x how much they are fading', columns: ['recalls'], real: 'prioritised replay (what was surprising is replayed more) and memory retrieval scoring (recency, importance, relevance)', type: 'F',
    same: 'what mattered and what is relevant is retrieved first', differs: 'the tag is felt arousal, not a TD error; no importance-sampling correction (nothing is trained on it by gradient)', evidence: 'literature', refs: ['Schaul et al. 2016', 'Park et al. 2023'], tested: 'code', visual: null },

  // ---- the economy, the search, the people
  { id: 'energy', yasmine: 'energy: facts she is told bring it, living and recalling spend it', columns: ['energy'], real: 'none in supervised training. The nearest thing is the supply of fresh data against what the model consumes (a finite corpus, repeated epochs)', type: 'A',
    same: 'a balance of new information against use', differs: 'training has no such balance; it is Yasmine\'s own law, chosen so that information is her food', evidence: 'proposal', tested: 'log', visual: 'the brightness of the light' },
  { id: 'hunger', yasmine: 'hunger = 1 - energy / 0.6', columns: ['hunger'], real: 'a data stream that has run dry: nothing new in the corpus, the model repeats what it has seen', type: 'A',
    same: 'no new information is arriving', differs: 'a real model does not suffer from it; it overfits or stalls', evidence: 'proposal', tested: 'log', visual: 'the edges of the picture darkening and closing in', log: 'On the real log hunger is 0 while the first examples are fresh, rises to 1 within about 300 steps of going round the same ones, and drops when the new digits arrive; the model itself was not suffering: it was overfitting.' },
  { id: 'homeostasis', yasmine: 'need (hunger and frustration) as a deviation from a set point; reward = the change in need', columns: ['reward'], real: 'homeostatic reinforcement learning: reward as reduction of the distance from a physiological set point; a shaping reward that is a difference of potentials', type: 'H',
    same: 'R = scale x (Phi\' - Phi), Phi = -(need); sums to the change in need over any stretch', differs: 'nothing reads it: no policy is learned from it', evidence: 'literature', refs: ['Keramati & Gutkin 2014', 'Ng, Harada & Russell 1999'], tested: 'code', visual: null },
  { id: 'expectation', yasmine: 'expect: whether she expects to be fed this window; fed or not; the 2 x 2 table of feelings', columns: ['expect_told', 'rpe', 'P'], real: 'a reward prediction error: the value estimate against the reward received', type: 'F',
    same: 'surprise at the outcome, signed; an unexpected reward is the strongest positive', differs: 'the expectation is the map\'s (or her last window), not a learned value function; the numbers of the table are set by hand, not fitted', evidence: 'literature', refs: ['Mellers et al. 1997', 'Rutledge et al. 2014'], tested: 'code+log', visual: 'a bloom when food comes unexpected; a recoil when it fails' },
  { id: 'mood', yasmine: 'mood: a slow average (100 windows) of the pleasure, arousal and dominance', columns: ['mood_P', 'mood_P_old'], real: 'a running average of recent prediction errors', type: 'H',
    same: 'an exponential moving average of the error signal', differs: 'its job in training is nil here; in a person it biases learning (Eldar et al.)', evidence: 'literature', refs: ['Eldar, Rutledge, Dolan & Niv 2016'], tested: 'code', visual: 'the colour temperature, drifting slowly' },
  { id: 'frustration', yasmine: 'frustration: grows each window hungry and not fed (and when expected food is not found), eased by being fed', columns: ['frus'], real: 'a patience counter: epochs without improvement (early stopping, reduce-on-plateau)', type: 'F',
    same: 'a counter that grows while nothing improves and resets on improvement', differs: 'it also hurts, wakes her and makes her hurry; a patience counter only triggers a rule', evidence: 'literature', refs: ['Amsel (frustration theory)'], tested: 'code+log', visual: 'static and tension in the picture, growing with the length of the search', log: "Against the real log's validation patience counter (steps since the validation loss last improved, over 300) her frustration correlates at 0.61: the same job, moderately, and both saturate at 1." },
  { id: 'buff', yasmine: 'ecstasy: unexpected food while hungry gives a buff that fades; for a while she learns and recalls more', columns: ['buff'], real: 'a temporary rise of the learning rate after a surprising success', type: 'F',
    same: 'plasticity is raised for a while by a positive surprise', differs: 'Joffily and Coricelli have negative valence raising the learning rate: the sign is the other way', evidence: 'proposal', tested: 'code+log', visual: 'a flare that lingers and fades', log: 'On the real log it fires once, at step 2000, when new data arrive unannounced after 1500 steps of the same examples (buff 1.0).' },
  { id: 'scouting', yasmine: 'hungry, with no new fact for a while, she heads for the richest place within her sense, and hurries', columns: ['mode', 'dist_home_m'], real: 'exploration: choosing where to get data next (curiosity, a data sampler, a curriculum)', type: 'F',
    same: 'when nothing new is learned, go where there may be more', differs: 'a hand-written rule, not a learned policy', evidence: 'literature', refs: ['Oudeyer & Kaplan 2007', 'Charnov 1976 (leave a patch when the rate falls to the average)'], tested: 'code', visual: 'the camera leaving: the walk speeds up, the trail lengthens' },
  { id: 'sampler', yasmine: 'the food map and her sense (how far she can tell where facts are left)', columns: ['food_here', 'food_near'], real: 'how much of the dataset the sampler can see', type: 'F',
    same: 'what can be chosen depends on what is visible', differs: 'geographical', evidence: 'proposal', tested: 'code', visual: null },
  { id: 'tuner', yasmine: 'the supervisor: DeepSeek turns eight dials of the mind, within a factor of 2 of their start, three at a time, 20% at a time; it cannot touch the energy economy', columns: ['p_tau0', 'p_recallTemp'], real: 'hyperparameter tuning with a language model in the loop; a bounded search space; reward-tampering safeguards', type: 'F',
    same: 'a slow outer loop adjusts the learner\'s settings from summaries of how training is going', differs: 'eight hand-picked dials; it reads summaries, not logs; it may not edit the reward', evidence: 'literature', refs: ['Ma et al. 2023 (Eureka: LLM-written rewards)', 'Everitt et al. 2021 (reward tampering)', 'Amodei et al. 2016'], tested: 'code', visual: null },
  { id: 'overseer', yasmine: 'the parent: starving for 90 windows, she is put down where there is food, by a rule or by DeepSeek choosing among four places', columns: ['rescues'], real: 'an intervention by an overseer: resetting the environment, choosing the training data, human feedback', type: 'F',
    same: 'someone outside the learner changes what it is given when it is stuck', differs: 'it has a cost (moves per day) that the headline energy hides, so it is counted', evidence: 'literature', refs: ['Christiano et al. 2017', 'Knox & Stone 2009', 'Skalse et al. 2022 (a proxy can be raised without the aim being served)'], tested: 'code', visual: 'a cut: the picture is lifted and set down elsewhere' },
  { id: 'guard', yasmine: 'the health check: every number is finite and in range, else pulled back and counted', columns: ['health_fixes'], real: 'numerical guards: clipping, NaN checks, clamped parameters', type: 'H',
    same: 'the same operation', differs: 'on a few hundred scalars', evidence: 'textbook', tested: 'code', visual: 'a flicker, a dropped frame' },
  { id: 'dashboard', yasmine: 'the energy curve, the memory matrix, the comparison pages', columns: [], real: 'a training dashboard (loss curves, histograms, run comparison)', type: 'F',
    same: 'a view of how training is going', differs: 'built for a person to read as a life, not for debugging', evidence: 'textbook', tested: null, visual: 'the curve is itself a picture' },
  { id: 'narration', yasmine: 'Jasmine: tells chosen moments, every claim checked against the rows', columns: [], real: 'interpretability and logging: an explanation of the run in words', type: 'F',
    same: 'an account of what happened in training', differs: 'the account is checked for faithfulness (88% for the observer, 75% for the Lynch manner in the first test)', evidence: 'proposal', tested: null, visual: 'captions, sparingly' },

  // ---- what is drawn and has no mechanism behind it
  { id: 'face', yasmine: 'the face: eyes wide with arousal and heavy with low energy, brows with mood, marks when hungry', columns: ['P', 'A', 'D', 'energy', 'hunger'], real: 'none', type: 'A',
    same: 'nothing: it is a drawing of the state', differs: 'it carries no claim that she feels', evidence: 'proposal', tested: null, visual: 'the face' },
  { id: 'sound', yasmine: 'a hum that deepens with hunger, noise that thickens with frustration, a chord that opens on ecstasy', columns: ['hunger', 'frus', 'buff'], real: 'none', type: 'A',
    same: 'nothing: a sonification, chosen', differs: 'the mapping is ours and is to be shown beside the film', evidence: 'proposal', tested: null, visual: 'the soundtrack' },
  { id: 'body_graph', yasmine: 'the body page (web/body.html): her concept graph as a building made of flesh: a concept is a room (bigger = stronger), an association a corridor, the floors the order of birth (older below), the tower narrowing and turning as it rises', columns: ['nodes', 'strength'], real: 'none: the model\'s representation drawn as architecture. (The nearest real thing is a visualisation of a learned embedding or of a network\'s units.)', type: 'A',
    same: 'what is real is the number of rooms, their strength, which are linked, and when each was born; the positions in the building, the tower shape and the twist are chosen', differs: 'the 2D layout comes from a force-directed layout of the graph, not from anything the data mean; time is the graph\'s own birth counter, which also counts dream learning, so the floors are approximate', evidence: 'proposal', tested: null, visual: 'rooms of veined flesh, corridors between them, the newly born tissue glowing' },
  { id: 'body_breath', yasmine: 'the flesh breathes faster and trembles with arousal, and thins with hunger', columns: ['A', 'hunger'], real: 'none', type: 'A',
    same: 'nothing: the rate, the amplitude and the thinning are chosen', differs: 'breath is not a quantity of the model; it is a way of showing arousal and hunger', evidence: 'proposal', tested: null, visual: 'the walls swell and sink; in hunger the flesh draws inwards and darkens into the fog' },
  { id: 'body_pulses', yasmine: 'each recall sends a pulse of light along a corridor', columns: ['recalls'], real: 'none (replay or retrieval has no visible path in a real network)', type: 'A',
    same: 'the number of pulses follows the number of recalls; which corridor is chosen at random, among the strong ones that exist, because the data do not say which concept was recalled', differs: 'the path of a pulse is not the path of a real recall', evidence: 'proposal', tested: null, visual: 'points of light travelling along the corridors' },
  { id: 'body_eye', yasmine: 'the eye on top of the tower: the pupil opens with arousal, the eyelid is heavy when energy is low, and it turns to face the viewer', columns: ['energy', 'A'], real: 'none', type: 'A',
    same: 'nothing: it is the face (web/face.js) given a body', differs: 'it carries no claim that she sees or feels', evidence: 'proposal', tested: null, visual: 'an eye of flesh at the top of the building' },
  { id: 'pain', yasmine: 'the level of pain in her pleasure while she searches', columns: ['P', 'frus', 'mood_P'], real: 'none (training loss that stays high is the nearest: no improvement, a stuck run)', type: 'A',
    same: 'the run is stuck', differs: 'a stuck run does not hurt; the picture says it does', evidence: 'proposal', tested: null, visual: 'static, narrowing, a drained palette' },
];

// the unit test that covers each row marked tested: 'code' (the test file is checked to exist, in test_mapping)
export const TEST_FILE = {
  pred_loss: 'test_learn.mjs', quant_loss: 'test_learn.mjs', loss: 'test_learn.mjs', capacity_growth: 'test_learn.mjs', habituation: 'test_learn.mjs', strength_decay: 'test_learn.mjs',
  importance: 'test_learn.mjs', recall_temperature: 'test_learn.mjs', replay: 'test_learn.mjs', priority: 'test_learn.mjs', homeostasis: 'test_learn.mjs', expectation: 'test_learn.mjs',
  mood: 'test_learn.mjs', frustration: 'test_learn.mjs', buff: 'test_learn.mjs', scouting: 'test_food.mjs', sampler: 'test_food.mjs', tuner: 'test_supervisor.mjs', overseer: 'test_parent.mjs', guard: 'test_learn.mjs',
};
for (const m of MAPPING) if (m.tested && m.tested.includes('code')) m.testFile = TEST_FILE[m.id];

// What real training has that Yasmine has nothing like. Listed so that the artwork does not borrow them without saying.
export const GAPS = [
  'gradients and backpropagation: nothing is differentiated; learning is competitive and local',
  'parameter count, scale, compute: a few hundred prototypes and one linear predictor',
  'the optimizer (momentum, Adam state) and the learning-rate schedule',
  'batch size and epochs: one input per step, never twice',
  'a validation or test set, the generalisation gap, overfitting: nothing is held out in Yasmine, so nothing there can overfit in the sense the term has (on a real log her laws can be run on the validation loss: see train_vs_val)',
  'the loss landscape, local minima, saddle points, instability of training at a high learning rate',
  'distributed or mixed-precision training',
  'evaluation on benchmarks',
  'a policy learned from a reward: Yasmine\'s behaviour is written by hand; the reward column is recorded and read by nothing',
];
