// The season simulation's inner loop (src/engine/forecast.ts playSeason and simulateCounts) in C, standing in for the
// Swift kernel PLAN.md proposes: does compiled code get the same tallies from the same seeded stream, and how fast?
// Reads the flat input run.mjs writes, prints one line of tallies a team. No median games or locked results.
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <time.h>

enum { TEAMS = 32, GAMES = 400, ROUNDS = 8, LEVEL_SLOT = 4095, REPEATS = 20 };

static double next(FILE *f) {
  double x = 0;
  if (fscanf(f, "%lf", &x) != 1) return 0;
  return x;
}

static uint32_t mix32(uint32_t h) {
  h ^= h >> 16;
  h *= 0x7feb352dU;
  h ^= h >> 15;
  h *= 0x846ca68bU;
  return h ^ (h >> 16);
}

static double tail(double q) {
  double r = sqrt(-2 * log(q));
  return (((((-7.784894002430293e-3 * r - 3.223964580411365e-1) * r - 2.400758277161838) * r - 2.549732539343734) * r + 4.374664141464968) * r + 2.938163982698783) /
         ((((7.784695709041462e-3 * r + 3.224671290700398e-1) * r + 2.445134137142996) * r + 3.754408661907416) * r + 1);
}

static double phiInv(double p) {
  if (p < 0.02425) return tail(p);
  if (p > 1 - 0.02425) return -tail(1 - p);
  double q = p - 0.5, r = q * q;
  return ((((((-3.969683028665376e1 * r + 2.209460984245205e2) * r - 2.759285104469687e2) * r + 1.38357751867269e2) * r - 3.066479806614716e1) * r + 2.506628277459239) * q) /
         (((((-5.447609879822406e1 * r + 1.615858368580409e2) * r - 1.556989798598866e2) * r + 6.680131188771972e1) * r - 1.328068155288572e1) * r + 1);
}

static double simNormal(uint32_t seed, int sim, int slot, int team) {
  uint32_t h = mix32(seed ^ ((uint32_t)(sim + 1) * 0x9e3779b1U));
  h = mix32(h ^ ((uint32_t)(slot + 1) * 0x85ebca6bU));
  h = mix32(h ^ ((uint32_t)(team + 1) * 0xc2b2ae35U));
  return phiInv((h + 0.5) / 4294967296.0);
}

int main(int argc, char **argv) {
  FILE *f = argc > 1 ? fopen(argv[1], "r") : NULL;
  if (!f) return 1;
  uint32_t seed = (uint32_t)next(f);
  int sims = next(f);
  double sigma = next(f), tau = next(f);
  int n = next(f), nPlayoff = next(f), size = next(f), byes = next(f), games = next(f), rounds = next(f);
  if (n > TEAMS || size > TEAMS || games > GAMES || rounds > ROUNDS) return 1;
  int team[TEAMS], division[TEAMS], order[TEAMS], weeks[ROUNDS], week[ROUNDS][8], gameWeek[GAMES], ia[GAMES], ib[GAMES];
  double wins0[TEAMS], pf0[TEAMS], roundMean[ROUNDS][TEAMS], ma[GAMES], mb[GAMES];
  for (int i = 0; i < n; i++) team[i] = next(f);
  for (int i = 0; i < n; i++) wins0[i] = next(f);
  for (int i = 0; i < n; i++) pf0[i] = next(f);
  for (int i = 0; i < n; i++) division[i] = next(f);
  for (int i = 0; i < size; i++) order[i] = next(f);
  for (int r = 0; r < rounds; r++) {
    weeks[r] = next(f);
    if (weeks[r] > 8) return 1;
    for (int k = 0; k < weeks[r]; k++) week[r][k] = next(f);
    for (int i = 0; i < n; i++) roundMean[r][i] = next(f);
  }
  for (int g = 0; g < games; g++) {
    gameWeek[g] = next(f);
    ia[g] = next(f);
    ib[g] = next(f);
    ma[g] = next(f);
    mb[g] = next(f);
  }

  static double won[TEAMS];
  static long playoffs[TEAMS], bye[TEAMS], final[TEAMS], title[TEAMS], seeds[TEAMS][TEAMS + 1];
  double best = 1e9;
  for (int rep = 0; rep < REPEATS; rep++) {
    struct timespec t0, t1;
    memset(won, 0, sizeof won);
    memset(playoffs, 0, sizeof playoffs);
    memset(bye, 0, sizeof bye);
    memset(final, 0, sizeof final);
    memset(title, 0, sizeof title);
    memset(seeds, 0, sizeof seeds);
    clock_gettime(CLOCK_MONOTONIC, &t0);
    for (int s = 0; s < sims; s++) {
      double w[TEAMS], pf[TEAMS], level[TEAMS];
      for (int i = 0; i < n; i++) {
        w[i] = wins0[i];
        pf[i] = pf0[i];
        level[i] = tau * simNormal(seed, s, LEVEL_SLOT, team[i]);
      }
      for (int g = 0; g < games; g++) {
        int a = ia[g], b = ib[g];
        double sa = ma[g] + level[a] + sigma * simNormal(seed, s, gameWeek[g], team[a]);
        double sb = mb[g] + level[b] + sigma * simNormal(seed, s, gameWeek[g], team[b]);
        pf[a] += sa;
        pf[b] += sb;
        if (sa > sb) w[a]++;
        else w[b]++;
      }
      // By record, points for breaking ties; then the division winners first (seedOrder).
      int byRecord[TEAMS], standings[TEAMS], seen[TEAMS], winner[TEAMS] = {0}, divisions = 0, k = 0;
      for (int i = 0; i < n; i++) {
        int j = i;
        while (j > 0 && (w[i] > w[byRecord[j - 1]] || (w[i] == w[byRecord[j - 1]] && pf[i] > pf[byRecord[j - 1]]))) {
          byRecord[j] = byRecord[j - 1];
          j--;
        }
        byRecord[j] = i;
      }
      for (int i = 0; i < n; i++) {
        int d = division[byRecord[i]], skip = d < 0;
        for (int q = 0; q < divisions; q++) skip |= seen[q] == d;
        if (skip) continue;
        seen[divisions++] = d;
        winner[byRecord[i]] = 1;
      }
      if (divisions < 2) memset(winner, 0, sizeof winner);
      for (int pass = 1; pass >= 0; pass--)
        for (int i = 0; i < n; i++)
          if (winner[byRecord[i]] == pass) standings[k++] = byRecord[i];
      for (int i = 0; i < n; i++) {
        int t = standings[i];
        seeds[t][i + 1]++;
        won[t] += w[t];
        if (i < nPlayoff) playoffs[t]++;
        if (i < byes) bye[t]++;
      }
      int alive[TEAMS];
      for (int i = 0; i < size; i++) alive[i] = order[i] <= nPlayoff ? standings[order[i] - 1] : -1;
      for (int r = 0, m = size; m > 1; r++, m /= 2) {
        if (m == 2)
          for (int i = 0; i < 2; i++)
            if (alive[i] >= 0) final[alive[i]]++;
        for (int i = 0; i < m; i += 2) {
          int side[2] = {alive[i], alive[i + 1]};
          double score[2];
          if (side[0] < 0 || side[1] < 0) {
            alive[i / 2] = side[0] < 0 ? side[1] : side[0];
            continue;
          }
          for (int q = 0; q < 2; q++) {
            score[q] = roundMean[r][side[q]];
            for (int z = 0; z < weeks[r]; z++) score[q] += level[side[q]] + sigma * simNormal(seed, s, week[r][z], team[side[q]]);
          }
          alive[i / 2] = score[0] >= score[1] ? side[0] : side[1];
        }
      }
      if (size && alive[0] >= 0) title[alive[0]]++;
    }
    clock_gettime(CLOCK_MONOTONIC, &t1);
    double ms = (t1.tv_sec - t0.tv_sec) * 1e3 + (t1.tv_nsec - t0.tv_nsec) / 1e6;
    if (ms < best) best = ms;
  }
  fprintf(stderr, "%s: %d seasons, best of %d: %.1f ms\n", argv[1], sims, REPEATS, best);
  for (int i = 0; i < n; i++) {
    printf("%d %.15g %ld %ld %ld %ld", team[i], won[i], playoffs[i], bye[i], final[i], title[i]);
    for (int k = 0; k <= n; k++) printf(" %ld", seeds[i][k]);
    puts("");
  }
}
