// The season simulation (src/engine/seasonBank.ts, with compile's output from src/engine/forecast.ts) in C, standing in
// for the Swift kernel PLAN.md describes: every kind of run the app makes, on every shape of league the golden check has
// (divisions, byes, median games, two-week rounds, locked results). Reads what run.mjs writes; prints raw tallies.
#pragma STDC FP_CONTRACT OFF // no fused multiply-adds: JavaScript never does them, and arm64 compilers do by default
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
enum { T = 32, GMAX = 400, RMAX = 8, WMAX = 4, LEVEL_SLOT = 4095 };

static uint32_t mix32(uint32_t h) {
  h ^= h >> 16; h *= 0x7feb352dU; h ^= h >> 15; h *= 0x846ca68bU;
  return h ^ (h >> 16);
}
static double tail(double q) {
  double r = sqrt(-2 * log(q));
  return (((((-7.784894002430293e-3 * r - 3.223964580411365e-1) * r - 2.400758277161838) * r - 2.549732539343734) * r + 4.374664141464968) * r + 2.938163982698783) /
         ((((7.784695709041462e-3 * r + 3.224671290700398e-1) * r + 2.445134137142996) * r + 3.754408661907416) * r + 1);
}
static double phiInv(double p) {
  if (p <= 0) return -INFINITY;
  if (p >= 1) return INFINITY;
  if (p < 0.02425) return tail(p);
  if (p > 1 - 0.02425) return -tail(1 - p);
  double q = p - 0.5, r = q * q;
  return ((((((-3.969683028665376e1 * r + 2.209460984245205e2) * r - 2.759285104469687e2) * r + 1.38357751867269e2) * r - 3.066479806614716e1) * r + 2.506628277459239) * q) /
         (((((-5.447609879822406e1 * r + 1.615858368580409e2) * r - 1.556989798598866e2) * r + 6.680131188771972e1) * r - 1.328068155288572e1) * r + 1);
}
static double phi(double x) {
  double t = 1 / (1 + 0.3275911 * (fabs(x) / M_SQRT2));
  double y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-(x * x) / 2);
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}
static double simNormal(uint32_t seed, int sim, int slot, int team) {
  uint32_t h = mix32(seed ^ ((uint32_t)(sim + 1) * 0x9e3779b1U));
  h = mix32(h ^ ((uint32_t)(slot + 1) * 0x85ebca6bU));
  h = mix32(h ^ ((uint32_t)(team + 1) * 0xc2b2ae35U));
  return phiInv((h + 0.5) / 4294967296.0);
}
static void lockedScores(int aWins, double *sa, double *sb, double mu, double sd) {
  double d = *sa - *sb;
  if ((d > 0) == aWins && d != 0) return;
  double sum = *sa + *sb, p0 = phi(-mu / sd), u = phi((d - mu) / sd);
  double level = aWins ? p0 + (p0 > 0 ? u / p0 : 0.5) * (1 - p0) : (p0 < 1 ? (u - p0) / (1 - p0) : 0.5) * p0;
  double m = mu + sd * phiInv(fmin(1 - 1e-12, fmax(1e-12, level)));
  if (aWins ? !(m > 0) : !(m < 0)) m = aWins ? 1e-6 : -1e-6;
  *sa = (sum + m) / 2;
  *sb = (sum - m) / 2;
}

typedef struct { int week, ia, ib, lock; double ma, mb; } Game; /* lock: -1 open, 1 a wins, 0 b wins */
typedef struct {
  uint32_t seed; int from, sims, n, nPlayoff, size, byes, G, R, median, divisions, W;
  double sigma, tau, sd, wins0[T], pf0[T], roundMean[RMAX][T];
  int team[T], division[T], order[T], rw[RMAX], week[RMAX][WMAX], at[RMAX];
  Game g[GMAX];
} In;
typedef struct { double *level, *game, *playoff; } Bank;
typedef struct { double wins[T], pf[T], level[T], sc[GMAX * 2]; int won[GMAX], order[T]; } Season;

static double num(FILE *f) { double x; if (fscanf(f, "%lf", &x) != 1) exit(2); return x; }
static In *readIn(FILE *f) {
  In *p = calloc(1, sizeof *p);
  p->seed = num(f); p->from = num(f); p->sims = num(f); p->sigma = num(f); p->tau = num(f); p->n = num(f); p->nPlayoff = num(f);
  p->size = num(f); p->byes = num(f); p->G = num(f); p->R = num(f); p->median = num(f); p->divisions = num(f);
  if (p->n > T || p->size > T || p->G > GMAX || p->R > RMAX) exit(3);
  p->sd = M_SQRT2 * p->sigma;
  for (int i = 0; i < p->n; i++) p->team[i] = num(f);
  for (int i = 0; i < p->n; i++) p->wins0[i] = num(f);
  for (int i = 0; i < p->n; i++) p->pf0[i] = num(f);
  for (int i = 0; i < p->n; i++) p->division[i] = num(f);
  for (int i = 0; i < p->size; i++) p->order[i] = num(f);
  for (int r = 0; r < p->R; r++) {
    p->at[r] = p->W;
    p->rw[r] = num(f);
    if (p->rw[r] > WMAX) exit(3);
    for (int k = 0; k < p->rw[r]; k++) p->week[r][k] = num(f);
    p->W += p->rw[r];
    for (int i = 0; i < p->n; i++) p->roundMean[r][i] = num(f);
  }
  for (int g = 0; g < p->G; g++) p->g[g] = (Game){.week = num(f)}, p->g[g].ia = num(f), p->g[g].ib = num(f), p->g[g].ma = num(f), p->g[g].mb = num(f), p->g[g].lock = num(f);
  return p;
}
static Bank draw(const In *p) {
  Bank b = {malloc(sizeof(double) * p->sims * p->n), malloc(sizeof(double) * (p->sims * p->G * 2 + 1)), malloc(sizeof(double) * (p->sims * p->W * p->n + 1))};
  for (int k = 0; k < p->sims; k++) {
    int s = p->from + k;
    for (int i = 0; i < p->n; i++) b.level[k * p->n + i] = simNormal(p->seed, s, LEVEL_SLOT, p->team[i]);
    for (int g = 0; g < p->G; g++) {
      b.game[(k * p->G + g) * 2] = simNormal(p->seed, s, p->g[g].week, p->team[p->g[g].ia]);
      b.game[(k * p->G + g) * 2 + 1] = simNormal(p->seed, s, p->g[g].week, p->team[p->g[g].ib]);
    }
  }
  for (int i = 0; i < p->sims * p->W * p->n; i++) b.playoff[i] = NAN;
  return b;
}
static void playRegular(const In *p, const Bank *b, int k, Season *s, int flip, int flipTo) {
  for (int i = 0; i < p->n; i++) {
    s->wins[i] = p->wins0[i];
    s->pf[i] = p->pf0[i];
    s->level[i] = p->tau * b->level[k * p->n + i];
  }
  struct { int i; double x; } wk[T * 2];
  int m = 0;
  for (int gi = 0; gi < p->G; gi++) {
    const Game *g = &p->g[gi];
    double sa = g->ma + s->level[g->ia] + p->sigma * b->game[(k * p->G + gi) * 2], sb = g->mb + s->level[g->ib] + p->sigma * b->game[(k * p->G + gi) * 2 + 1];
    int lock = gi == flip ? flipTo : g->lock;
    if (lock >= 0) lockedScores(lock, &sa, &sb, g->ma + s->level[g->ia] - g->mb - s->level[g->ib], p->sd);
    s->sc[gi * 2] = sa; s->sc[gi * 2 + 1] = sb;
    s->pf[g->ia] += sa; s->pf[g->ib] += sb;
    s->won[gi] = sa > sb;
    s->wins[sa > sb ? g->ia : g->ib]++;
    if (!p->median) continue;
    for (int q = 0; q < 2; q++) { /* a stable insertion, highest first */
      double x = q ? sb : sa; int i = q ? g->ib : g->ia, j = m++;
      while (j > 0 && wk[j - 1].x < x) wk[j] = wk[j - 1], j--;
      wk[j].i = i; wk[j].x = x;
    }
    if (gi == p->G - 1 || p->g[gi + 1].week != g->week) {
      for (int j = 0; j < m / 2; j++) s->wins[wk[j].i]++;
      m = 0;
    }
  }
}
static const int *standings(const In *p, Season *s, int *out) {
  int *o = s->order; /* rebuilt from the front each season */
  for (int i = 0; i < p->n; i++) {
    int j = i - 1;
    while (j >= 0 && (s->wins[i] > s->wins[o[j]] || (s->wins[i] == s->wins[o[j]] && s->pf[i] > s->pf[o[j]]))) o[j + 1] = o[j], j--;
    o[j + 1] = i;
  }
  if (!p->divisions) return o;
  int win[T] = {0}, seen[T], d = 0, k = 0;
  for (int i = 0; i < p->n; i++) {
    int v = p->division[o[i]], skip = v < 0;
    for (int q = 0; q < d; q++) skip |= seen[q] == v;
    if (!skip) seen[d++] = v, win[o[i]] = 1;
  }
  if (d < 2) return o;
  for (int pass = 1; pass >= 0; pass--) for (int i = 0; i < p->n; i++) if (win[o[i]] == pass) out[k++] = o[i];
  return out;
}
typedef struct { double wins[T]; long playoffs[T], bye[T], fin[T], title[T], seeds[T][T + 1]; long reach[T][RMAX], win[T][RMAX]; /* and one team: its records in its open games, who it meets */ int open; long rec[GMAX][2], opp[RMAX][T + 1], first[T + 1][T + 1]; } Tally;
static double score(const In *p, Bank *b, int k, int r, int i, const double *level) {
  double x = p->roundMean[r][i];
  for (int j = 0; j < p->rw[r]; j++) {
    double *z = &b->playoff[(k * p->W + p->at[r] + j) * p->n + i];
    if (isnan(*z)) *z = simNormal(p->seed, p->from + k, p->week[r][j], p->team[i]);
    x += level[i] + p->sigma * *z;
  }
  return x;
}
static void run(const In *p, Bank *b, int me, Tally *t) {
  static Season s;
  int tmp[T];
  memset(t, 0, sizeof *t);
  for (int i = 0; i < p->n; i++) s.order[i] = i;
  for (int g = 0; g < p->G; g++) t->open += p->g[g].lock < 0 && (p->g[g].ia == me || p->g[g].ib == me);
  for (int k = 0; k < p->sims; k++) {
    playRegular(p, b, k, &s, -1, 0);
    const int *st = standings(p, &s, tmp);
    int seed = 1, won = 0;
    while (st[seed - 1] != me) seed++;
    for (int g = 0; g < p->G; g++) if (p->g[g].lock < 0) won += s.won[g] ? p->g[g].ia == me : p->g[g].ib == me;
    t->rec[won][0]++;
    t->rec[won][1] += seed <= p->nPlayoff && p->size;
    if (p->size) {
      int alive[T];
      for (int i = 0; i < p->size; i++) alive[i] = p->order[i] <= p->nPlayoff ? st[p->order[i] - 1] : -1;
      for (int r = 0, m = p->size; m > 1; r++, m /= 2) {
        if (m == 2) for (int i = 0; i < 2; i++) if (alive[i] >= 0) t->fin[alive[i]]++;
        for (int i = 0; i < m; i += 2) {
          int x = alive[i], y = alive[i + 1], w;
          if (x < 0 || y < 0) {
            w = x < 0 ? y : x;
            if (w >= 0) t->reach[w][r]++;
          } else {
            double sx = score(p, b, k, r, x, s.level), sy = score(p, b, k, r, y, s.level);
            w = sx >= sy ? x : y;
            t->reach[x][r]++; t->reach[y][r]++;
          }
          if (w >= 0) t->win[w][r]++;
          if (x == me || y == me) {
            int other = (x == me ? y : x) + 1; /* 0: a bye */
            t->opp[r][other]++;
            if (!r) t->first[seed][other]++;
          }
          alive[i / 2] = w;
        }
      }
      if (alive[0] >= 0) t->title[alive[0]]++;
    }
    for (int q = 0; q < p->n; q++) {
      int i = st[q];
      t->seeds[i][q + 1]++;
      t->wins[i] += s.wins[i];
      if (q < p->nPlayoff && p->size) t->playoffs[i]++;
      if (q < p->byes) t->bye[i]++;
    }
  }
}
static int isIn(const In *p, Season *s, int me) {
  int tmp[T], r = 0;
  if (!p->size) return 0;
  if (p->divisions) { const int *st = standings(p, s, tmp); while (st[r] != me) r++; return r < p->nPlayoff; }
  for (int j = 0; j < p->n; j++)
    if (j != me && (s->wins[j] > s->wins[me] || (s->wins[j] == s->wins[me] && (s->pf[j] > s->pf[me] || (s->pf[j] == s->pf[me] && j < me))))) r++;
  return r < p->nPlayoff;
}
static void levers(const In *p, const Bank *b, int me, long *inA, long *inB) {
  static Season s, s2;
  memset(inA, 0, sizeof(long) * GMAX); memset(inB, 0, sizeof(long) * GMAX);
  for (int i = 0; i < p->n; i++) s.order[i] = s2.order[i] = i;
  for (int k = 0; k < p->sims; k++) {
    playRegular(p, b, k, &s, -1, 0);
    int base = isIn(p, &s, me);
    for (int gi = 0; gi < p->G; gi++) {
      const Game *g = &p->g[gi];
      if (g->lock >= 0) continue;
      int a = s.won[gi], flipped;
      if (p->median) {
        playRegular(p, b, k, &s2, gi, !a);
        flipped = isIn(p, &s2, me);
      } else {
        double sa = s.sc[gi * 2], sb = s.sc[gi * 2 + 1], w0 = s.wins[g->ia], w1 = s.wins[g->ib], p0 = s.pf[g->ia], p1 = s.pf[g->ib];
        lockedScores(!a, &sa, &sb, g->ma + s.level[g->ia] - g->mb - s.level[g->ib], p->sd);
        s.wins[g->ia] += a ? -1 : 1; s.wins[g->ib] += a ? 1 : -1;
        s.pf[g->ia] = p0 - s.sc[gi * 2] + sa; s.pf[g->ib] = p1 - s.sc[gi * 2 + 1] + sb;
        flipped = isIn(p, &s, me);
        s.wins[g->ia] = w0; s.wins[g->ib] = w1; s.pf[g->ia] = p0; s.pf[g->ib] = p1;
      }
      if (a) inA[gi] += base, inB[gi] += flipped; else inB[gi] += base, inA[gi] += flipped;
    }
  }
}
static double ms(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec / 1e6; }
int main(int argc, char **argv) {
  FILE *f = argc > 1 ? fopen(argv[1], "r") : NULL;
  if (!f) return 1;
  int runs = num(f), me = num(f);
  static Tally t; static long inA[GMAX], inB[GMAX];
  In **p = malloc(sizeof *p * runs);
  for (int i = 0; i < runs; i++) p[i] = readIn(f);
  double t0 = ms();
  Bank b = draw(p[0]);
  double t1 = ms(), first = 0;
  for (int i = 0; i < runs; i++) {
    run(p[i], &b, me, &t);
    if (!i) first = ms() - t1;
    for (int j = 0; j < p[i]->n; j++) {
      printf("%d %.15g %ld %ld %ld %ld", p[i]->team[j], t.wins[j], t.playoffs[j], t.bye[j], t.fin[j], t.title[j]);
      for (int k = 1; k <= p[i]->n; k++) printf(" %ld", t.seeds[j][k]);
      for (int r = 0; r < p[i]->R; r++) printf(" %ld/%ld", t.reach[j][r], t.win[j][r]);
      puts("");
    }
    printf("mine");
    for (int w = 0; w <= t.open; w++) printf(" %ld/%ld", t.rec[w][0], t.rec[w][1]);
    for (int r = 0; r < p[i]->R; r++) for (int j = 0; j <= p[i]->n; j++) printf(" %ld", t.opp[r][j]);
    for (int k = 1; k <= p[i]->n; k++) for (int j = 0; j <= p[i]->n; j++) printf(" %ld", t.first[k][j]);
    puts("");
  }
  double t2 = ms();
  levers(p[0], &b, me, inA, inB);
  double t3 = ms();
  for (int g = 0; g < p[0]->G; g++) printf("%ld %ld\n", inA[g], inB[g]);
  fprintf(stderr, "%-24s draw %.1f + first run %.1f = %.1f ms; %d runs (stakes, trade) %.1f ms; levers %.1f ms\n", argv[1], t1 - t0, first, t1 - t0 + first, runs, t2 - t1, t3 - t2);
  return 0;
}
