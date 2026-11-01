# Yasmine and the training of a real model: what corresponds to what

Generated from `web/mapping.js` by `node scripts/build_mapping_doc.mjs`; edit that file, not this one. `node scripts/test_mapping.mjs` checks the table against the rows she writes and checks some rows on a real SGD run.

## How to read it

Every thing in Yasmine's small mind that has a counterpart in real training is listed with **the kind of correspondence**, so that none is assumed:

- **H, homologous.** The same operation or arithmetic, only smaller or simpler. Can be checked by running both.
- **F, functional analogue.** It does the same job in the learning, by another mechanism. What is the same and what is not is written down.
- **A, artistic.** A correspondence we chose, for expression. No mechanism is claimed. It comes with the picture or sound it is drawn as.
- **X, no counterpart.** No counterpart (see the gaps at the end).

**Evidence** is `literature` (a paper was found for it by search, at the level of the abstract; the paper itself is still to be read), `textbook` (standard machine learning, not looked up here) or `proposal` (ours, with nothing behind it yet). **Tested** is `toy` (a toy SGD run), `log` (the training log of a real small network, scripts/real_training), `code` (a unit test of her mind, named), or none; some are tested more than one way.

Counts: 14 homologous, 21 functional analogues, 16 artistic. Of the 51, 36 are tested and 16 have a paper behind them.

## H: homologous

### step

- **In Yasmine:** one window: ten seconds of her time, one update of the mind
- **In real training:** one optimizer step on a batch of size 1 (online learning); 27000 windows are 27000 steps, a "day" is 8640
- **The same:** one update per input, in order, no epochs
- **Not the same:** no mini-batches, no repeated passes over the data; the data are her route, which is not stationary
- **Evidence:** textbook
- **Tested:** no
- **Read in rows.csv:** `id`, `t`
- **Drawn or heard as (an artistic choice):** the frame rate of the film: one window is one frame

### drift

- **In Yasmine:** her route: the places change as she walks, and with them the statistics of x
- **In real training:** a non-stationary data stream (concept drift, distribution shift)
- **The same:** the input distribution changes during learning
- **Not the same:** the changes are geographical and she partly chooses them (hunger sends her)
- **Evidence:** textbook
- **Tested:** a toy SGD run; a real training log
- **Read in rows.csv:** `place`, `dist_home_m`
- **Drawn or heard as (an artistic choice):** the place name appearing and changing

### pred_loss

- **In Yasmine:** predErr: how far the normalised-LMS predictor was from the next sensory features (web/learn.js Predictor)
- **In real training:** a self-supervised next-step prediction loss (next token, next frame), squared error
- **The same:** predict the next input from the last, error as loss, online gradient-like update (NLMS)
- **Not the same:** linear, 10 features, step size 0.3; not a deep network
- **Evidence:** textbook
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `pred_err`

### quant_loss

- **In Yasmine:** quant: distance from the input to the nearest concept
- **In real training:** vector-quantisation distortion (the distance to the nearest codebook vector)
- **The same:** a codebook of prototypes pulled towards the data, error = distance to the winner
- **Not the same:** competitive learning with a growing graph, no gradient through a network
- **Evidence:** literature (Fritzke 1995 (growing neural gas))
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `quant`

### loss

- **In Yasmine:** err: the root mean square of predErr and quant
- **In real training:** the total training loss, a combination of two terms
- **The same:** a scalar per step that the rest of the system watches
- **Not the same:** it is not minimised by a gradient: the two parts are learned by their own rules
- **Evidence:** textbook
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `surprise`

### seeds

- **In Yasmine:** the same seed and the same world, run at the same time, give the same run, row for row apart from the time stamp; before 2026-11-01 two runs of the same condition drifted apart on the live map
- **In real training:** random seeds, and the variance between runs with different seeds
- **The same:** results are read over several seeds; a repeat of a condition measures the noise that is left
- **Not the same:** much of the drift was not initialisation but the map tiles loaded without waiting, now removed in the background mind (the page does not wait for tiles); the light comes from the real GMT moment, so runs at different hours differ and a fast run lives under one real hour; what can also part two runs is Wikipedia or the tiles failing in one of them, and a language model's answers in a supervised run; that a repeat run at the same time measures only that is a claim checked on one pair of 1500-window runs, not yet on a whole matrix
- **Evidence:** textbook
- **Tested:** code, test_smoke.mjs

### progress

- **In Yasmine:** progress: (slow average of err - fast average) / slow average; pleasure P_old = tanh(3 x progress)
- **In real training:** the slope of the smoothed training loss (two moving averages, as on a training dashboard)
- **The same:** the sign and size of how fast the loss is falling
- **Not the same:** two exponential averages (5 and 33 steps), a tanh; the feeling is a reading of the loss, not a part of training
- **Evidence:** literature (Schmidhuber 2010 (fun = learning progress); Joffily & Coricelli 2013 (valence = minus the rate of change of free energy); Oudeyer & Kaplan 2007)
- **Tested:** a toy SGD run; a real training log
- **On the real training log:** On a real network (a 64-64-10 MLP on noisy digits, scripts/real_training/train_mlp.py) the loss jumps when new digits arrive at step 2000: old pleasure -1.0 and arousal 0.84; it falls fast while it learns the new digits, and is near 0 on the plateaus.
- **Read in rows.csv:** `progress`, `P_old`
- **Drawn or heard as (an artistic choice):** the slow brightening of the picture while she is learning

### loss_spike

- **In Yasmine:** arousal A_old: the z-score of err against its running mean and variance
- **In real training:** a loss-spike or anomaly detector on the training curve
- **The same:** how unusual this step's loss is against its recent history
- **Not the same:** tanh of half the z-score
- **Evidence:** textbook
- **Tested:** a toy SGD run; a real training log
- **On the real training log:** On the real network the old arousal correlates with the gradient norm at 0.42: a spike in the loss comes with a spike in the gradient, but the two are not the same thing.
- **Read in rows.csv:** `A_old`
- **Drawn or heard as (an artistic choice):** a flash on the frame

### plateau

- **In Yasmine:** progress near 0 for a long time
- **In real training:** a loss plateau
- **The same:** no further improvement
- **Not the same:** boredom is our word for it (Schmidhuber: once mastered it stops being rewarding)
- **Evidence:** literature (Schmidhuber 2010)
- **Tested:** a toy SGD run; a real training log
- **Read in rows.csv:** `progress`
- **Drawn or heard as (an artistic choice):** the picture settling to grey

### recall_temperature

- **In Yasmine:** recall picks among the top 12 by softmax(score / temperature); hunger raises the temperature
- **In real training:** softmax sampling temperature (as in decoding)
- **The same:** the same formula: higher temperature, flatter choice, more variety
- **Not the same:** over 12 stored concepts, not a vocabulary
- **Evidence:** textbook
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `recalls`, `rumination`
- **Drawn or heard as (an artistic choice):** the ghosts that come back: many and unsteady when she is hungry

### homeostasis

- **In Yasmine:** need (hunger and frustration) as a deviation from a set point; reward = the change in need
- **In real training:** homeostatic reinforcement learning: reward as reduction of the distance from a physiological set point; a shaping reward that is a difference of potentials
- **The same:** R = scale x (Phi' - Phi), Phi = -(need); sums to the change in need over any stretch
- **Not the same:** nothing reads it: no policy is learned from it
- **Evidence:** literature (Keramati & Gutkin 2014; Ng, Harada & Russell 1999)
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `reward`

### mood

- **In Yasmine:** mood: a slow average (100 windows) of the pleasure, arousal and dominance
- **In real training:** a running average of recent prediction errors
- **The same:** an exponential moving average of the error signal
- **Not the same:** its job in training is nil here; in a person it biases learning (Eldar et al.)
- **Evidence:** literature (Eldar, Rutledge, Dolan & Niv 2016)
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `mood_P`, `mood_P_old`
- **Drawn or heard as (an artistic choice):** the colour temperature, drifting slowly

### guard

- **In Yasmine:** the health check: every number is finite and in range, else pulled back and counted
- **In real training:** numerical guards: clipping, NaN checks, clamped parameters
- **The same:** the same operation
- **Not the same:** on a few hundred scalars
- **Evidence:** textbook
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `health_fixes`
- **Drawn or heard as (an artistic choice):** a flicker, a dropped frame

### room_sense

- **In Yasmine:** (not used in the body page for now: the room's light is off) a laptop camera (or the eye-brooch) as her sense: the six visual features of a camera frame (brightness, contrast, saturation, hue variety, edge density, frame change) go to the mind as a partial sensor window, once a second, and take the place of the simulated senses
- **In real training:** a sensor stream as the model's input
- **The same:** real measurements in place of simulated ones, through the same normalisation (z-scores against what has been usual in the room); only numbers leave the page, and the senses the device lacks are taken as usual, so they neither disturb her nor teach her
- **Not the same:** six numbers a second from a 64 x 48 picture, not the picture
- **Evidence:** proposal
- **Tested:** code, test_camera.mjs
- **On the real training log:** On a fake camera driving the live mind (a slider for the light): the rows read provenance "sensed (webcam)", and darkening the room to 0.08 gave a brightness z of -2.96 and an old pleasure of about -1.0.
- **Read in rows.csv:** `luminance_mean`, `z_luminance_mean`, `frame_change`, `provenance`

## F: functional analogue

### stream

- **In Yasmine:** the input x: 10 simulated sensory features and a 32-number vector of the facts she has been told about the place
- **In real training:** a training example: features and a text embedding
- **The same:** a vector per step, partly from a signal and partly from text
- **Not the same:** the senses are simulated from the map; the text vector is a hash of words, not a learned embedding
- **Evidence:** proposal
- **Tested:** no
- **Read in rows.csv:** `luminance_mean`, `loudness_rel`, `told`

### prototypes

- **In Yasmine:** concepts: 42-number prototypes in a graph (300 at most), linked when they win together
- **In real training:** the learned representation: a codebook, or the units of a growing network
- **The same:** what has been learned is kept as prototypes of the data
- **Not the same:** a few hundred prototypes, not millions of weights; meaning is statistical and named afterwards by where she was
- **Evidence:** literature (Fritzke 1995; Parisi et al. 2019 (self-organising networks in lifelong learning))
- **Tested:** no
- **Read in rows.csv:** `nodes`
- **Drawn or heard as (an artistic choice):** the dots of the matrix canvas; links are the lines

### capacity_growth

- **In Yasmine:** a new concept is inserted every 15 windows, between the most erring concept and its most erring neighbour, up to a cap
- **In real training:** growing the model where it fits worst; a fixed capacity limit
- **The same:** capacity is added where the error is, and is bounded
- **Not the same:** whole units appear; no architecture search
- **Evidence:** literature (Fritzke 1995)
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `nodes`
- **Drawn or heard as (an artistic choice):** a new dot lighting up

### confidence

- **In Yasmine:** dominance D_old: how far the fast average of err is below its long mean
- **In real training:** whether the current loss is under its running average (a crude confidence)
- **The same:** the sign says whether she is doing better than usual
- **Not the same:** dominance is a name from affect theory; training has no such quantity
- **Evidence:** proposal
- **Tested:** no
- **Read in rows.csv:** `D_old`

### train_vs_val

- **In Yasmine:** her feelings are read from the loss she is given; given the training loss they cannot see overfitting
- **In real training:** the training loss against the validation loss: overfitting is the gap between them
- **The same:** the same laws run on either loss; the validation loss gives the unease that the training loss hides
- **Not the same:** Yasmine has no held-out data: this row exists only when her laws are run on a real log (web/trainlog.js)
- **Evidence:** proposal
- **Tested:** a real training log
- **On the real training log:** Steps 500-1900 of the real log: the training loss falls to 0.01 while the validation loss doubles (3.97 to 7.66); the pleasure read from the training loss is +0.19, read from the validation loss -0.04. A feeling taken from the training loss alone is blind to overfitting.

### habituation

- **In Yasmine:** hab = 1 / (1 + habit x heat): what she meets again and again teaches less
- **In real training:** a learning rate that shrinks with repeated exposure of the same unit (as in AdaGrad)
- **The same:** frequently updated units are updated less
- **Not the same:** per concept, driven by a decaying count of hits, not by accumulated squared gradients
- **Evidence:** textbook
- **Tested:** code, test_learn.mjs

### strength_decay

- **In Yasmine:** strength S falls with time, more slowly for what has been reinforced; below pruneBelow a concept is forgotten
- **In real training:** eviction from a bounded memory (a replay buffer, a cache), or pruning of low-importance units
- **The same:** memory is bounded and what is least kept goes
- **Not the same:** designed forgetting, not catastrophic forgetting; a real network does not decay unit by unit
- **Evidence:** literature (Anderson & Schooler 1991 (power-law forgetting; she decays exponentially per concept))
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `strength`, `forgot`
- **Drawn or heard as (an artistic choice):** dots dissolving, one by one

### interference

- **In Yasmine:** the winning concept moves towards each input; recall rebuilds it towards the cue
- **In real training:** catastrophic forgetting: new data overwrite what the same parameters held
- **The same:** a prototype used for new things stops being what it was
- **Not the same:** local to one prototype; not a shared weight matrix
- **Evidence:** literature (Parisi et al. 2019 (continual learning review))
- **Tested:** no
- **Drawn or heard as (an artistic choice):** a dot sliding away from where it was

### importance

- **In Yasmine:** reinforcement reinf (and the emotional tag) slows a concept's forgetting
- **In real training:** protecting the parameters that matter (importance-weighted regularisation, as in EWC)
- **The same:** what is important is kept from decaying
- **Not the same:** importance is a count of meetings and of felt strength, not a Fisher information
- **Evidence:** textbook
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `strength`

### replay

- **In Yasmine:** dreaming: recall a concept, imagine a point between it and a neighbour, learn from it a little
- **In real training:** replay: experience replay and, because what is replayed is generated from the concepts, generative / pseudo-rehearsal replay
- **The same:** stored structure is replayed into the learner while no new data arrive
- **Not the same:** it does not replay the stored facts themselves (the fast, episodic store) into the slow one, as complementary-learning-systems theory describes
- **Evidence:** literature (Kumaran, Hassabis & McClelland 2016)
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `recalls`
- **Drawn or heard as (an artistic choice):** the picture turning inwards: a few concepts brightening in turn

### priority

- **In Yasmine:** recall scores concepts by similarity x emotional tag x heat x how much they are fading
- **In real training:** prioritised replay (what was surprising is replayed more) and memory retrieval scoring (recency, importance, relevance)
- **The same:** what mattered and what is relevant is retrieved first
- **Not the same:** the tag is felt arousal, not a TD error; no importance-sampling correction (nothing is trained on it by gradient)
- **Evidence:** literature (Schaul et al. 2016; Park et al. 2023)
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `recalls`

### expectation

- **In Yasmine:** expect: whether she expects to be fed this window; fed or not; the 2 x 2 table of feelings
- **In real training:** a reward prediction error: the value estimate against the reward received
- **The same:** surprise at the outcome, signed; an unexpected reward is the strongest positive
- **Not the same:** the expectation is the map's (or her last window), not a learned value function; the numbers of the table are set by hand, not fitted
- **Evidence:** literature (Mellers et al. 1997; Rutledge et al. 2014)
- **Tested:** code, test_learn.mjs; a real training log
- **Read in rows.csv:** `expect_told`, `rpe`, `P`
- **Drawn or heard as (an artistic choice):** a bloom when food comes unexpected; a recoil when it fails

### frustration

- **In Yasmine:** frustration: grows each window hungry and not fed (and when expected food is not found), eased by being fed
- **In real training:** a patience counter: epochs without improvement (early stopping, reduce-on-plateau)
- **The same:** a counter that grows while nothing improves and resets on improvement
- **Not the same:** it also hurts, wakes her and makes her hurry; a patience counter only triggers a rule
- **Evidence:** literature (Amsel (frustration theory))
- **Tested:** code, test_learn.mjs; a real training log
- **On the real training log:** Against the real log's validation patience counter (steps since the validation loss last improved, over 300) her frustration correlates at 0.61: the same job, moderately, and both saturate at 1.
- **Read in rows.csv:** `frus`
- **Drawn or heard as (an artistic choice):** static and tension in the picture, growing with the length of the search

### buff

- **In Yasmine:** ecstasy: unexpected food while hungry gives a buff that fades; for a while she learns and recalls more
- **In real training:** a temporary rise of the learning rate after a surprising success
- **The same:** plasticity is raised for a while by a positive surprise
- **Not the same:** Joffily and Coricelli have negative valence raising the learning rate: the sign is the other way
- **Evidence:** proposal
- **Tested:** code, test_learn.mjs; a real training log
- **On the real training log:** On the real log it fires once, at step 2000, when new data arrive unannounced after 1500 steps of the same examples (buff 1.0).
- **Read in rows.csv:** `buff`
- **Drawn or heard as (an artistic choice):** a flare that lingers and fades

### scouting

- **In Yasmine:** hungry, with no new fact for a while, she heads for the richest place within her sense, and hurries
- **In real training:** exploration: choosing where to get data next (curiosity, a data sampler, a curriculum)
- **The same:** when nothing new is learned, go where there may be more
- **Not the same:** a hand-written rule, not a learned policy
- **Evidence:** literature (Oudeyer & Kaplan 2007; Charnov 1976 (leave a patch when the rate falls to the average))
- **Tested:** code, test_food.mjs
- **Read in rows.csv:** `mode`, `dist_home_m`
- **Drawn or heard as (an artistic choice):** the camera leaving: the walk speeds up, the trail lengthens

### sampler

- **In Yasmine:** the food map and her sense (how far she can tell where facts are left)
- **In real training:** how much of the dataset the sampler can see
- **The same:** what can be chosen depends on what is visible
- **Not the same:** geographical; in the area her list of articles covers (central London, counted exactly) the map holds the real number of facts of each article; anywhere else it is filled in by asking Wikipedia what lies round her (articles in the languages of the place and English), each article then expected to have 4 facts until she reads it (London averages 4.3, from 2.2 to 7.3 by neighbourhood), so what she smells there is the density of articles, not of facts; what she EXPECTS to be fed within 150 m counts only articles whose facts are known (her list, or articles she has read), never the guessed ones, because an expectation built on guesses made her sad for nothing (in Tokyo she was fed more than in London and her pleasure was -0.50 against -0.11, until this was changed)
- **Evidence:** proposal
- **Tested:** code, test_food.mjs
- **Read in rows.csv:** `food_here`, `food_near`

### tuner

- **In Yasmine:** the supervisor: DeepSeek turns eight dials of the mind, within a factor of 2 of their start, three at a time, 20% at a time; it cannot touch the energy economy
- **In real training:** hyperparameter tuning with a language model in the loop; a bounded search space; reward-tampering safeguards
- **The same:** a slow outer loop adjusts the learner's settings from summaries of how training is going
- **Not the same:** eight hand-picked dials; it reads summaries, not logs; it may not edit the reward
- **Evidence:** literature (Ma et al. 2023 (Eureka: LLM-written rewards); Everitt et al. 2021 (reward tampering); Amodei et al. 2016)
- **Tested:** code, test_supervisor.mjs
- **Read in rows.csv:** `p_tau0`, `p_recallTemp`

### overseer

- **In Yasmine:** the parent: starving for 90 windows, she is put down where there is food, by a rule or by DeepSeek choosing among four places
- **In real training:** an intervention by an overseer: resetting the environment, choosing the training data, human feedback
- **The same:** someone outside the learner changes what it is given when it is stuck
- **Not the same:** it has a cost (moves per day) that the headline energy hides, so it is counted
- **Evidence:** literature (Christiano et al. 2017; Knox & Stone 2009; Skalse et al. 2022 (a proxy can be raised without the aim being served))
- **Tested:** code, test_parent.mjs
- **Read in rows.csv:** `rescues`
- **Drawn or heard as (an artistic choice):** a cut: the picture is lifted and set down elsewhere

### dashboard

- **In Yasmine:** the energy curve, the memory matrix, the comparison pages
- **In real training:** a training dashboard (loss curves, histograms, run comparison)
- **The same:** a view of how training is going
- **Not the same:** built for a person to read as a life, not for debugging
- **Evidence:** textbook
- **Tested:** no
- **Drawn or heard as (an artistic choice):** the curve is itself a picture

### narration

- **In Yasmine:** Jasmine: tells chosen moments, every claim checked against the rows
- **In real training:** interpretability and logging: an explanation of the run in words
- **The same:** an account of what happened in training
- **Not the same:** the account is checked for faithfulness (88% for the observer, 75% for the Lynch manner in the first test)
- **Evidence:** proposal
- **Tested:** no
- **Drawn or heard as (an artistic choice):** captions, sparingly

### jasmine_operator

- **In Yasmine:** Jasmine (a language model, DeepSeek) hears a person and puts Yasmine down in another place, sets the light and the rain, or pauses her; lets her dream only when a person asks for it in their own words (once in 60 windows at most); asked to feed her, or to change her place without saying where, it chooses from its own knowledge of the world a place with much written about it where she has not been (the page checks that against where she has been and against a count of the Wikipedia articles there before she is put down), asked to starve her the code picks the place where her map has least
- **In real training:** an operator (a person, or an agent standing in for one) changing which data the learner sees without touching its weights: curriculum and data mixing (richer or poorer data), a deliberate distribution shift, pausing or changing the pace of a run
- **The same:** the learner's data stream is changed from outside, and what the learner makes of the new data is its own: moving her to a place with nothing to learn leaves her hungry exactly as a data-poor stage leaves a model with no progress
- **Not the same:** nothing is trained on the operator's words and the operator is not optimising anything; the model's guess of which place is rich is a guess (it is checked against a count of articles, and a place with almost none is refused), and what it may not do is give her anything: there is no action that carries a fact or food, only a place, so what she learns she reads where she stands; the places she has been to are kept from it by the code; there is no action for her energy, hunger, mood, memory or the dials of her learning, nor for her pace; the one exception is a dream, which is a recall and replay that changes her memory and costs energy: it is passed on only when the person's own words ask for it (checked by the server and the page, a word list, so a request in a language it does not know is refused and a misheard one may pass), at most once in 60 windows, marked on the curve as the audience's, via Jasmine; so the energy economy stays hers except for what the audience asks for in words; a move is a jump the real learner never makes (a data loader does not teleport)
- **Evidence:** textbook
- **Tested:** code, test_agent.mjs
- **Read in rows.csv:** `place`, `dist_home_m`, `energy`, `hunger`
- **Drawn or heard as (an artistic choice):** a blue ◇ on the curve where she was put down, the map jumping to the new place, and Jasmine's answer in words at the foot of the screen and in a voice

## A: artistic

### energy

- **In Yasmine:** energy: facts she is told bring it, living and recalling spend it
- **In real training:** none in supervised training. The nearest thing is the supply of fresh data against what the model consumes (a finite corpus, repeated epochs)
- **The same:** a balance of new information against use
- **Not the same:** training has no such balance; it is Yasmine's own law, chosen so that information is her food
- **Evidence:** proposal
- **Tested:** a real training log
- **Read in rows.csv:** `energy`
- **Drawn or heard as (an artistic choice):** the brightness of the light

### hunger

- **In Yasmine:** hunger = 1 - energy / 0.6
- **In real training:** a data stream that has run dry: nothing new in the corpus, the model repeats what it has seen
- **The same:** no new information is arriving
- **Not the same:** a real model does not suffer from it; it overfits or stalls
- **Evidence:** proposal
- **Tested:** a real training log
- **On the real training log:** On the real log hunger is 0 while the first examples are fresh, rises to 1 within about 300 steps of going round the same ones, and drops when the new digits arrive; the model itself was not suffering: it was overfitting.
- **Read in rows.csv:** `hunger`
- **Drawn or heard as (an artistic choice):** the edges of the picture darkening and closing in

### face

- **In Yasmine:** the face: eyes wide with arousal and heavy with low energy, brows with mood, marks when hungry
- **In real training:** none
- **The same:** nothing: it is a drawing of the state
- **Not the same:** it carries no claim that she feels
- **Evidence:** proposal
- **Tested:** no
- **Read in rows.csv:** `P`, `A`, `D`, `energy`, `hunger`
- **Drawn or heard as (an artistic choice):** the face

### sound

- **In Yasmine:** a hum that deepens with hunger, noise that thickens with frustration, a chord that opens on ecstasy
- **In real training:** none
- **The same:** nothing: a sonification, chosen
- **Not the same:** the mapping is ours and is to be shown beside the film
- **Evidence:** proposal
- **Tested:** no
- **Read in rows.csv:** `hunger`, `frus`, `buff`
- **Drawn or heard as (an artistic choice):** the soundtrack

### body_graph

- **In Yasmine:** the body page (web/body.html): her concept graph as a building made of flesh: a concept is a room (bigger = stronger), an association a corridor, the floors the order of birth (older below), the tower narrowing and turning as it rises
- **In real training:** none: the model's representation drawn as architecture. (The nearest real thing is a visualisation of a learned embedding or of a network's units.)
- **The same:** what is real is the number of rooms, their strength, which are linked, and when each was born; the positions in the building, the tower shape and the twist are chosen
- **Not the same:** the 2D layout comes from a force-directed layout of the graph, not from anything the data mean; time is the graph's own birth counter, which also counts dream learning, so the floors are approximate
- **Evidence:** proposal
- **Tested:** no
- **Read in rows.csv:** `nodes`, `strength`
- **Drawn or heard as (an artistic choice):** rooms of veined flesh, corridors between them, the newly born tissue glowing

### body_breath

- **In Yasmine:** the flesh breathes faster and trembles with arousal, and thins with hunger
- **In real training:** none
- **The same:** nothing: the rate, the amplitude and the thinning are chosen
- **Not the same:** breath is not a quantity of the model; it is a way of showing arousal and hunger
- **Evidence:** proposal
- **Tested:** no
- **Read in rows.csv:** `A`, `hunger`
- **Drawn or heard as (an artistic choice):** the walls swell and sink; in hunger the flesh draws inwards and darkens into the fog

### body_pulses

- **In Yasmine:** each recall sends a pulse of light along a corridor
- **In real training:** none (replay or retrieval has no visible path in a real network)
- **The same:** the number of pulses follows the number of recalls; which corridor is chosen at random, among the strong ones that exist, because the data do not say which concept was recalled
- **Not the same:** the path of a pulse is not the path of a real recall
- **Evidence:** proposal
- **Tested:** no
- **Read in rows.csv:** `recalls`
- **Drawn or heard as (an artistic choice):** points of light travelling along the corridors

### body_eye

- **In Yasmine:** the eye on top of the tower: the pupil opens with arousal, the eyelid is heavy when energy is low, and it turns to face the viewer
- **In real training:** none
- **The same:** nothing: it is the face (web/face.js) given a body
- **Not the same:** it carries no claim that she sees or feels
- **Evidence:** proposal
- **Tested:** no
- **Read in rows.csv:** `energy`, `A`
- **Drawn or heard as (an artistic choice):** an eye of flesh at the top of the building

### ambient_mood

- **In Yasmine:** (not used for now) the law --laws ambient=1: the room's brightness against what has been usual lifts or lowers her pleasure, by at most 0.25 (off by default: no experiment uses it)
- **In real training:** none
- **The same:** nothing: a chosen link from the light of the room to her mood, for a room with an audience; apart from it, the light reaches her only as a prediction error
- **Not the same:** whether light and mood are linked in a person is not claimed here
- **Evidence:** proposal
- **Tested:** code, test_learn.mjs
- **Read in rows.csv:** `P`, `z_luminance_mean`
- **Drawn or heard as (an artistic choice):** a darker room makes her mood sink: the flesh turns grey-blue and dries

### audience_gaze

- **In Yasmine:** the eye turns towards the nearest face the camera sees (MediaPipe face landmarker, in the page; only the position of a face is used)
- **In real training:** none
- **The same:** nothing: it is the audience given to the body as a gaze
- **Not the same:** it does not enter the mind, and it carries no claim that she sees
- **Evidence:** proposal
- **Tested:** no
- **Drawn or heard as (an artistic choice):** the eye follows a face; faces present warm the glow a little

### body_growth

- **In Yasmine:** a concept born is a room that swells from nothing and a corridor that reaches out towards it; a concept forgotten shrinks away; everything that moves does so smoothly (web/bodymodel.js)
- **In real training:** none (a network's units do not appear and disappear this way)
- **The same:** what is real is that a concept was born or forgotten, and when; how it looks while it does so (the pace, the easing) is chosen
- **Not the same:** the animation of growth is not a measurement
- **Evidence:** proposal
- **Tested:** code, test_bodymodel.mjs
- **Read in rows.csv:** `nodes`, `forgot`
- **Drawn or heard as (an artistic choice):** new tissue glows as it grows; the forgotten dissolve

### phone_camera

- **In Yasmine:** a phone's gyroscope turns the body's virtual camera: it looks along what the phone points at, so when a person turns, the camera turns (docs/phone_gyro.md)
- **In real training:** none
- **The same:** nothing: the audience's body given to the camera
- **Not the same:** it does not enter the mind; it needs HTTPS to reach a phone's sensors
- **Evidence:** proposal
- **Tested:** code, test_bodymodel.mjs
- **Drawn or heard as (an artistic choice):** the view of the building turns as the person turns

### human_form

- **In Yasmine:** her body gathers into a walking human figure when she feels well (order), and her rooms wander at random when she does not or is frustrated (diffusion)
- **In real training:** sampling temperature / noise level: low and the model keeps to the distribution it was fitted to (a human prior, as in fine-tuning towards human preferences with a penalty for leaving a reference model), high and it explores; in a diffusion model the noise level is a time step from the data to noise
- **The same:** the one knob between keeping to a prior and exploring: the nearest real quantity is the temperature or the noise level, and the pull to a reference is the KL penalty of preference fine-tuning
- **Not the same:** nothing in her is fitted to a human figure and no loss pulls her to one: the figure, its walk and which concept sits where are chosen for the picture; her pleasure sets the knob here, while in a model it is set by the sampler or the loss
- **Evidence:** proposal (Ho, Jain & Abbeel 2020 (denoising diffusion); Ziegler et al. 2019 (fine-tuning with a KL penalty to a reference model))
- **Tested:** code, test_human.mjs
- **Read in rows.csv:** `P`, `mood_P`, `frus`, `hunger`, `energy`
- **Drawn or heard as (an artistic choice):** the building, when she is unwell, loosens and drifts; when she is well it draws together into a figure that walks at her pace, stooped and short of stride when she is hungry

### audience_arms

- **In Yasmine:** the arms of the figure follow the arms of the people in front of the camera (one more pair of arms, lower on the chest, for each further person, up to three); the legs stand
- **In real training:** imitation of a demonstrator: behaviour cloning of observed poses, or retargeting a human pose onto a character
- **The same:** a pose estimated from video is turned into joint directions and copied, low-passed, onto a body of another shape
- **Not the same:** nothing is learned: there is no policy, loss or training, only a filter between a pose estimator (MediaPipe) and the joints; she does not choose to imitate and it does not depend on how she feels (her mood only decides how much of her is the figure); the extra pairs of arms are a way of drawing more people
- **Evidence:** proposal
- **Tested:** code, test_mimic.mjs
- **Drawn or heard as (an artistic choice):** a many-armed figure that mirrors the people in front of it; arms at rest sway slowly when nobody is there

### twin_readout

- **In Yasmine:** Jasmine, her twin (a language model), is given a packet of Yasmine's own state (her pleasure, arousal, energy, hunger and frustration; where she has been; what she was told; what she dreamt; her strongest concepts; what happened to her; how her body is drawn) and answers whatever the audience says; the tone of her voice is set by a plain rule from Yasmine's numbers (low and slow when she is in pain, restless when she is starving)
- **In real training:** a language model that reads a training run's telemetry (loss curves, samples, logs, checkpoints) and reports on it or acts on the run, an assistant monitoring a model; and generation conditioned on a scalar state (a control code, a persona or a steering signal set from an internal quantity)
- **The same:** a second model is shown a learner's internal numbers and speaks about them; the conditioning of its voice on those numbers is one-way, from the learner to the speaker
- **Not the same:** the numbers are given to it as text, not read from activations or weights, so this is monitoring and not interpretability; nothing in Yasmine is trained by what Jasmine says and nothing in Jasmine is trained by Yasmine; the model can confabulate and nothing here checks what it says of her (the narrator's claims are checked against the rows, these are not); "all-knowing" means only that nothing about Yasmine is kept from her, the packet is all she has of her; the rule that sets the voice is ours
- **Evidence:** proposal
- **Tested:** code, test_agent.mjs
- **Read in rows.csv:** `P`, `mood_P`, `energy`, `hunger`, `frus`, `place`, `known`
- **Drawn or heard as (an artistic choice):** Jasmine's words at the foot of the screen and in a voice that is slow and low when Yasmine is in pain, warm when she is glad

### pain

- **In Yasmine:** the level of pain in her pleasure while she searches
- **In real training:** none (training loss that stays high is the nearest: no improvement, a stuck run)
- **The same:** the run is stuck
- **Not the same:** a stuck run does not hurt; the picture says it does
- **Evidence:** proposal
- **Tested:** no
- **Read in rows.csv:** `P`, `frus`, `mood_P`
- **Drawn or heard as (an artistic choice):** static, narrowing, a drained palette

## X: what real training has that Yasmine has nothing like

Listed so that the artwork does not borrow them without saying.

- gradients and backpropagation: nothing is differentiated; learning is competitive and local
- parameter count, scale, compute: a few hundred prototypes and one linear predictor
- the optimizer (momentum, Adam state) and the learning-rate schedule
- batch size and epochs: one input per step, never twice
- a validation or test set, the generalisation gap, overfitting: nothing is held out in Yasmine, so nothing there can overfit in the sense the term has (on a real log her laws can be run on the validation loss: see train_vs_val)
- the loss landscape, local minima, saddle points, instability of training at a high learning rate
- distributed or mixed-precision training
- evaluation on benchmarks
- a policy learned from a reward: Yasmine's behaviour is written by hand; the reward column is recorded and read by nothing
