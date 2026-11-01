#!/usr/bin/env python3
# A real, small neural network trained by SGD, with its log written for the grammar (web/trainlog.js). numpy only: the gradients are written out,
# so that the gradient norm can be logged, and nothing depends on the machine's deep-learning libraries.
#   python3 scripts/real_training/train_mlp.py [--out data/real/mlp_log.csv] [--seed 3]
# The task (scikit-learn's bundled 8x8 digits, no download) is arranged to have the arcs a training run has:
#   steps 0-1999    only the digits 0-4 are available, 300 training examples with 15% of their labels wrong: it learns them, then goes round the same
#                   examples again and again (the data have run dry: nothing is new), and the validation set (all ten digits) cannot improve.
#   step 2000       the digits 5-9 arrive (300 new examples): a windfall, and a shock, since the model has never seen them.
#   steps 2000-3499 learns them, then again goes round the same 600 examples.
#   step 3500       the learning rate is cut to a tenth; it goes on, and overfits its noisy labels: the training loss falls, the validation loss rises.
import argparse, csv, os
import numpy as np
from sklearn.datasets import load_digits

ap = argparse.ArgumentParser(); ap.add_argument('--out', default='data/real/mlp_log.csv'); ap.add_argument('--seed', type=int, default=3); ap.add_argument('--steps', type=int, default=5500)
a = ap.parse_args(); rng = np.random.default_rng(a.seed)
d = load_digits(); X = d.data / 16.0; y = d.target
idx = rng.permutation(len(X)); X, y = X[idx], y[idx]
def take(classes, n_train, n_val):
    m = np.isin(y, classes); xs, ys = X[m], y[m]; return (xs[:n_train], ys[:n_train].copy()), (xs[n_train:n_train + n_val], ys[n_train:n_train + n_val])
(trA, vaA), (trB, vaB) = take([0, 1, 2, 3, 4], 300, 200), take([5, 6, 7, 8, 9], 300, 200)
for tr in (trA, trB):   # 15% of the training labels are wrong
    wrong = rng.random(len(tr[1])) < 0.15; tr[1][wrong] = rng.integers(0, 10, wrong.sum())
Xv, yv = np.concatenate([vaA[0], vaB[0]]), np.concatenate([vaA[1], vaB[1]])

H = 64; W1 = rng.normal(0, 0.3, (64, H)); b1 = np.zeros(H); W2 = rng.normal(0, 0.3, (H, 10)); b2 = np.zeros(10)
params = [W1, b1, W2, b2]; vel = [np.zeros_like(p) for p in params]
def forward(x): h = np.maximum(0, x @ W1 + b1); z = h @ W2 + b2; z -= z.max(1, keepdims=True); p = np.exp(z); p /= p.sum(1, keepdims=True); return h, p
def loss_acc(x, t): _, p = forward(x); return float(-np.log(p[np.arange(len(t)), t] + 1e-12).mean()), float((p.argmax(1) == t).mean())

pool_x, pool_y, seen = trA[0].copy(), trA[1].copy(), np.zeros(len(trA[0]), bool)
lr, mu, B = 0.05, 0.9, 16; order, pos = rng.permutation(len(pool_x)), 0
os.makedirs(os.path.dirname(a.out) or '.', exist_ok=True)
with open(a.out, 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['step', 'epoch', 'lr', 'train_loss', 'train_acc', 'val_loss', 'val_acc', 'grad_norm', 'fresh', 'unseen_left', 'pool'])
    epoch = 0; vl, va = loss_acc(Xv, yv)
    for step in range(a.steps):
        if step == 2000:   # the digits 5-9 arrive
            pool_x = np.concatenate([pool_x, trB[0]]); pool_y = np.concatenate([pool_y, trB[1]]); seen = np.concatenate([seen, np.zeros(len(trB[0]), bool)]); order, pos = rng.permutation(len(pool_x)), 0; epoch += 1
        if step == 3500: lr = 0.005
        if pos + B > len(order): order, pos = rng.permutation(len(pool_x)), 0; epoch += 1
        bi = order[pos:pos + B]; pos += B; xb, yb = pool_x[bi], pool_y[bi]
        fresh = int((~seen[bi]).sum()); seen[bi] = True
        h, p = forward(xb); tl = float(-np.log(p[np.arange(B), yb] + 1e-12).mean()); ta = float((p.argmax(1) == yb).mean())
        g = p.copy(); g[np.arange(B), yb] -= 1; g /= B
        gW2 = h.T @ g; gb2 = g.sum(0); gh = g @ W2.T; gh[h <= 0] = 0; gW1 = xb.T @ gh; gb1 = gh.sum(0)
        grads = [gW1, gb1, gW2, gb2]; gn = float(np.sqrt(sum((q ** 2).sum() for q in grads)))
        for pr, v, gr in zip(params, vel, grads): v *= mu; v -= lr * gr; pr += v
        if step % 10 == 0: vl, va = loss_acc(Xv, yv)
        w.writerow([step, epoch, lr, round(tl, 5), round(ta, 4), round(vl, 5), round(va, 4), round(gn, 5), fresh, int((~seen).sum()), len(pool_x)])
print('wrote', a.out)
