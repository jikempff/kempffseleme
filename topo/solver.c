// Finite elements and topology optimisation on a grid of cubes.
// Conjugate gradients in double precision, preconditioned by one multigrid cycle in single precision.
// Build: clang --target=wasm32 -O3 -ffast-math -fno-finite-math-only -msimd128 -mbulk-memory -nostdlib -Wl,--no-entry -Wl,--export-dynamic -Wl,--strip-all -o solver.wasm solver.c
#include <wasm_simd128.h>
#define API __attribute__((visibility("default")))
typedef unsigned char u8;
__attribute__((import_module("env"), import_name("pow"))) double jpow(double, double);
static inline double root(double v) { return __builtin_sqrt(v); }
static inline double big(double a, double b) { return a > b ? a : b; }
static inline double small(double a, double b) { return a < b ? a : b; }

/* ---------- memory: one block that only grows, emptied for every new job ---------- */
extern u8 __heap_base;
static unsigned long top = 0;
API void reset(void) { top = (unsigned long)&__heap_base; }
API void *take(unsigned long n) {
  if (!top) reset();
  top = (top + 15) & ~15ul;
  unsigned long at = top;
  if (n > 0xfffff000ul - top) return 0;
  top += n;
  unsigned long have = __builtin_wasm_memory_size(0) * 65536ul;
  if (top > have && __builtin_wasm_memory_grow(0, (top - have + 65535) / 65536) == (unsigned long)-1) { top = at; return 0; }
  __builtin_memset((void *)at, 0, n);
  return (void *)at;
}
#define GET(var, type, n) if (!((var) = (type *)take((unsigned long)(n) * sizeof(type)))) return -1

/* ---------- levels ---------- */
typedef struct {
  int nx, ny, nz, ne, nn;
  int *cell, *node;     // grid position -> number, or -1
  int *en;              // 8 nodes of every element
  int *up;              // 8 parents of every node on the next level, 1/8 each
  float *K;             // 24 x 24 per element, coarse levels only
  float *inv, *x, *b, *r, *v;
  float w[2];
} Level;
#define TOPS 9
static Level L[TOPS];
static int levels, cases;
static double KE[576] __attribute__((aligned(16)));
static float KF[576] __attribute__((aligned(16)));
static float KP[8][576] __attribute__((aligned(16)));
static float W[8][8][8];  // child, its node, parent node
static int fresh;         // 1 until the first assembly: the eigenvalues are not known yet
static u8 *fixedNode, *kind;  // kind per element: 1 free, 2 always solid
static float *E;
static double *F[8], *U[8], *cr, *cz, *cp, *cq;
static double *chol; static int nc;
static float *x, *xp, *dc, *tmp;  // next density, density, gain, filtered gain
static const int CX[8] = {0,1,1,0,0,1,1,0}, CY[8] = {0,0,1,1,0,0,1,1}, CZ[8] = {0,0,0,0,1,1,1,1};

API double *matrix(void) { return KE; }
API int count(int what) { return what == 0 ? L[0].ne : what == 1 ? L[0].nn : levels; }
API int *nodes(void) { return L[0].node; }
API int *cells(void) { return L[0].cell; }
API double *force(int c) { return F[c]; }
API double *moved(int c) { return U[c]; }
API float *density(void) { return xp; }

static int shape(Level *l) {
  long g = (long)l->nx * l->ny * l->nz, n = (long)(l->nx + 1) * (l->ny + 1) * (l->nz + 1);
  GET(l->node, int, n);
  for (long i = 0; i < n; i++) l->node[i] = -1;
  int ne = 0;
  for (long i = 0; i < g; i++) if (l->cell[i] >= 0) l->cell[i] = ne++;
  l->ne = ne;
  GET(l->en, int, ne * 8l);
  int sx = l->nx + 1, sy = sx * (l->ny + 1), q = 0;
  for (int k = 0; k < l->nz; k++) for (int j = 0; j < l->ny; j++) for (int i = 0; i < l->nx; i++, q++) {
    int e = l->cell[q]; if (e < 0) continue;
    for (int a = 0; a < 8; a++) { int p = i + CX[a] + (j + CY[a]) * sx + (k + CZ[a]) * sy; l->node[p] = 0; l->en[e * 8 + a] = p; }
  }
  int nn = 0;
  for (long i = 0; i < n; i++) if (!l->node[i]) l->node[i] = nn++;
  for (long i = 0; i < ne * 8l; i++) l->en[i] = l->node[l->en[i]];
  l->nn = nn;
  GET(l->inv, float, nn * 3l + 4); GET(l->x, float, nn * 3l + 4); GET(l->b, float, nn * 3l + 4); GET(l->r, float, nn * 3l + 4); GET(l->v, float, nn * 3l + 4);
  for (int i = 0; i < nn * 3; i++) l->v[i] = 1.f + .37f * ((i * 7919) % 13 - 6);
  return 0;
}
// P^T K P for one child, leaving out the fixed nodes named in mask
static void fold(const float *K, const float w[8][8], int mask, float s, float *out) {
  float T[24 * 24] __attribute__((aligned(16)));
  __builtin_memset(T, 0, sizeof T);
  for (int f = 0; f < 8; f++) if (!(mask >> f & 1)) for (int c = 0; c < 8; c++) { float a = w[f][c]; if (a == 0) continue;
    for (int d = 0; d < 3; d++) { const float *k = K + (f * 3 + d) * 24; float *t = T + (c * 3 + d) * 24; for (int i = 0; i < 24; i++) t[i] += a * k[i]; } }
  for (int f = 0; f < 8; f++) if (!(mask >> f & 1)) for (int c = 0; c < 8; c++) { float a = w[f][c] * s; if (a == 0) continue;
    for (int r = 0; r < 24; r++) { const float *t = T + r * 24 + f * 3; float *o = out + r * 24 + c * 3; o[0] += a * t[0]; o[1] += a * t[1]; o[2] += a * t[2]; } }
}

// grid: kind of every cell (0 empty, 1 free, 2 solid). fix: 1 for every held grid node.
API int setup(int nx, int ny, int nz, u8 *grid, u8 *fix, int ncases) {
  levels = 0; cases = ncases; fresh = 1;
  for (int i = 0; i < 576; i++) KF[i] = KE[i];
  for (int o = 0; o < 8; o++) {
    for (int f = 0; f < 8; f++) for (int c = 0; c < 8; c++) {
      float a = (CX[o] + CX[f]) * .5f, b = (CY[o] + CY[f]) * .5f, g = (CZ[o] + CZ[f]) * .5f;
      W[o][f][c] = (CX[c] ? a : 1 - a) * (CY[c] ? b : 1 - b) * (CZ[c] ? g : 1 - g);
    }
    __builtin_memset(KP[o], 0, sizeof KP[o]); fold(KF, W[o], 0, 1, KP[o]);
  }
  Level *l = L; l->nx = nx; l->ny = ny; l->nz = nz;
  long g = (long)nx * ny * nz;
  GET(l->cell, int, g);
  for (long i = 0; i < g; i++) l->cell[i] = grid[i] ? 0 : -1;
  if (shape(l)) return -1;
  GET(kind, u8, l->ne); GET(fixedNode, u8, l->nn);
  for (long i = 0; i < g; i++) if (l->cell[i] >= 0) kind[l->cell[i]] = grid[i];
  long n = (long)(nx + 1) * (ny + 1) * (nz + 1);
  for (long i = 0; i < n; i++) if (l->node[i] >= 0) fixedNode[l->node[i]] = fix[i];
  levels = 1;
  while (levels < TOPS && L[levels - 1].nn > 250 && (L[levels - 1].nx > 1 || L[levels - 1].ny > 1 || L[levels - 1].nz > 1)) {
    Level *a = &L[levels - 1], *b = &L[levels];
    b->nx = (a->nx + 1) / 2; b->ny = (a->ny + 1) / 2; b->nz = (a->nz + 1) / 2;
    long m = (long)b->nx * b->ny * b->nz;
    GET(b->cell, int, m);
    for (long i = 0; i < m; i++) b->cell[i] = -1;
    int q = 0;
    for (int k = 0; k < a->nz; k++) for (int j = 0; j < a->ny; j++) for (int i = 0; i < a->nx; i++, q++)
      if (a->cell[q] >= 0) b->cell[i / 2 + (j / 2 + (long)(k / 2) * b->ny) * b->nx] = 0;
    if (shape(b)) return -1;
    GET(b->K, float, b->ne * 576l);
    GET(a->up, int, a->nn * 8l);
    int sx = b->nx + 1, sy = sx * (b->ny + 1); q = 0;
    for (int k = 0; k <= a->nz; k++) for (int j = 0; j <= a->ny; j++) for (int i = 0; i <= a->nx; i++, q++) {
      int id = a->node[q]; if (id < 0) continue;
      for (int c = 0; c < 8; c++) a->up[id * 8 + c] = b->node[(i + CX[c]) / 2 + (j + CY[c]) / 2 * sx + (k + CZ[c]) / 2 * sy];
    }
    levels++;
  }
  nc = L[levels - 1].nn * 3;
  chol = 0;
  if (nc <= 1500) { GET(chol, double, (long)nc * nc); }
  long nd = L[0].nn * 3l + 4;
  for (int c = 0; c < cases; c++) { GET(F[c], double, nd); GET(U[c], double, nd); }
  GET(cr, double, nd); GET(cz, double, nd); GET(cp, double, nd); GET(cq, double, nd);
  long ne = L[0].ne;
  GET(E, float, ne); GET(x, float, ne); GET(xp, float, ne); GET(dc, float, ne); GET(tmp, float, ne);
  return levels;
}

/* ---------- products ---------- */
static void hold(float *v) { for (int i = 0; i < L[0].nn; i++) if (fixedNode[i]) v[i * 3] = v[i * 3 + 1] = v[i * 3 + 2] = 0; }
static void holdd(double *v) { for (int i = 0; i < L[0].nn; i++) if (fixedNode[i]) v[i * 3] = v[i * 3 + 1] = v[i * 3 + 2] = 0; }
static void product(int q, const float *u, float *y) {
  Level *l = &L[q];
  __builtin_memset(y, 0, l->nn * 12ul);
  for (int e = 0; e < l->ne; e++) {
    const int *n = l->en + e * 8; const float *K = q ? l->K + e * 576l : KF;
    v128_t a0 = wasm_f32x4_splat(0), a1 = a0, a2 = a0, a3 = a0, a4 = a0, a5 = a0;
    for (int a = 0; a < 8; a++) for (int d = 0; d < 3; d++, K += 24) {
      v128_t s = wasm_v128_load32_splat(u + n[a] * 3 + d);
#define ADD(i) a##i = wasm_f32x4_add(a##i, wasm_f32x4_mul(s, wasm_v128_load(K + i * 4)))
      ADD(0); ADD(1); ADD(2); ADD(3); ADD(4); ADD(5);
    }
    float o[24] __attribute__((aligned(16)));
    v128_t s = wasm_f32x4_splat(q ? 1.f : E[e]);
#define PUT(i) wasm_v128_store(o + i * 4, wasm_f32x4_mul(a##i, s))
    PUT(0); PUT(1); PUT(2); PUT(3); PUT(4); PUT(5);
    for (int a = 0; a < 8; a++) { float *t = y + n[a] * 3; t[0] += o[a * 3]; t[1] += o[a * 3 + 1]; t[2] += o[a * 3 + 2]; }
  }
  if (!q) hold(y);
}
static void productd(const double *u, double *y) {
  Level *l = L;
  __builtin_memset(y, 0, l->nn * 24ul);
  for (int e = 0; e < l->ne; e++) {
    const int *n = l->en + e * 8; const double *K = KE;
    v128_t o[12]; for (int i = 0; i < 12; i++) o[i] = wasm_f64x2_splat(0);
    for (int a = 0; a < 8; a++) for (int d = 0; d < 3; d++, K += 24) {
      v128_t s = wasm_v128_load64_splat(u + n[a] * 3 + d);
#pragma clang loop unroll(full)
      for (int i = 0; i < 12; i++) o[i] = wasm_f64x2_add(o[i], wasm_f64x2_mul(s, wasm_v128_load(K + i * 2)));
    }
    double *v = (double *)o, s = E[e];
    for (int a = 0; a < 8; a++) { double *t = y + n[a] * 3; t[0] += s * v[a * 3]; t[1] += s * v[a * 3 + 1]; t[2] += s * v[a * 3 + 2]; }
  }
  holdd(y);
}

/* ---------- preconditioner ---------- */
API int assemble(double p, double soft) {
  Level *l = L;
  for (int e = 0; e < l->ne; e++) E[e] = soft + (1 - soft) * (p == 3 ? (double)xp[e] * xp[e] * xp[e] : p == 1 ? xp[e] : jpow(xp[e], p));
  for (int q = 1; q < levels; q++) {
    Level *a = &L[q - 1], *b = &L[q];
    __builtin_memset(b->K, 0, b->ne * 576ul * 4);
    int c = 0;
    for (int k = 0; k < a->nz; k++) for (int j = 0; j < a->ny; j++) for (int i = 0; i < a->nx; i++, c++) {
      int e = a->cell[c]; if (e < 0) continue;
      float *out = b->K + 576l * b->cell[i / 2 + (j / 2 + (long)(k / 2) * b->ny) * b->nx];
      int ix = i & 1, iy = j & 1, iz = k & 1, o = iz * 4 + (iy ? 3 - ix : ix), mask = 0;
      if (q == 1) {
        for (int n = 0; n < 8; n++) mask |= fixedNode[a->en[e * 8 + n]] << n;
        if (mask) fold(KF, W[o], mask, E[e], out);
        else { v128_t s = wasm_f32x4_splat(E[e]); const float *K = KP[o]; for (int n = 0; n < 576; n += 4) wasm_v128_store(out + n, wasm_f32x4_add(wasm_v128_load(out + n), wasm_f32x4_mul(s, wasm_v128_load(K + n)))); }
      } else fold(a->K + e * 576l, W[o], 0, 1, out);
    }
  }
  for (int q = 0; q < levels; q++) {
    l = &L[q]; int n = l->nn * 3;
    for (int i = 0; i < n; i++) l->inv[i] = 0;
    for (int e = 0; e < l->ne; e++) for (int a = 0; a < 8; a++) for (int d = 0; d < 3; d++) { int j = a * 3 + d; l->inv[l->en[e * 8 + a] * 3 + d] += q ? l->K[e * 576l + j * 25] : E[e] * KF[j * 25]; }
    float most = 0; for (int i = 0; i < n; i++) if (l->inv[i] > most) most = l->inv[i];
    for (int i = 0; i < n; i++) l->inv[i] = l->inv[i] > most * 1e-12f ? 1 / l->inv[i] : 0;
    if (q < levels - 1 || !chol) {  // largest eigenvalue, carried on from the last call
      double big2 = 1;
      if (!q) hold(l->v);
      for (int t = 0; t < (fresh ? 24 : 6); t++) {
        double s = 0; for (int i = 0; i < n; i++) s += (double)l->v[i] * l->v[i];
        float f = 1 / root(s + 1e-300); for (int i = 0; i < n; i++) l->v[i] *= f;
        product(q, l->v, l->r);
        s = 0; for (int i = 0; i < n; i++) { l->v[i] = l->r[i] * l->inv[i]; s += (double)l->v[i] * l->v[i]; }
        big2 = root(s);
      }
      double hi = big2 * 1.15, lo = hi * .22, m = (hi + lo) / 2, r = (hi - lo) / 2 * .70710678;
      l->w[0] = 1 / (m + r); l->w[1] = 1 / (m - r);
    }
  }
  if (chol) {  // direct solve on the coarsest level
    l = &L[levels - 1]; int n = nc;
    for (long i = 0; i < (long)n * n; i++) chol[i] = 0;
    for (int e = 0; e < l->ne; e++) for (int a = 0; a < 24; a++) for (int b = 0; b < 24; b++) {
      int i = l->en[e * 8 + a / 3] * 3 + a % 3, j = l->en[e * 8 + b / 3] * 3 + b % 3;
      if (levels == 1 && (fixedNode[i / 3] || fixedNode[j / 3])) continue;
      chol[(long)i * n + j] += levels > 1 ? l->K[e * 576l + a * 24 + b] : E[e] * KE[a * 24 + b];
    }
    double most = 0; for (int i = 0; i < n; i++) most = big(most, chol[(long)i * n + i]);
    for (int i = 0; i < n; i++) { double *d = &chol[(long)i * n + i]; *d += most * 1e-9; }
    for (int j = 0; j < n; j++) {
      double *cj = chol + (long)j * n;
      for (int i = 0; i <= j; i++) { double *ci = chol + (long)i * n, s = cj[i]; for (int k = 0; k < i; k++) s -= ci[k] * cj[k];
        if (i == j) { if (s < most * 1e-12) return -2; cj[j] = root(s); } else cj[i] = s / ci[i]; }
    }
  }
  fresh = 0;
  return 0;
}
static void sweep(int q, float w) {
  Level *l = &L[q]; int n = l->nn * 3;
  product(q, l->x, l->r);
  for (int i = 0; i < n; i++) l->x[i] += w * l->inv[i] * (l->b[i] - l->r[i]);
}
static void cycle(int q) {
  Level *l = &L[q]; int n = l->nn * 3;
  if (q == levels - 1) {
    if (chol) {
      double *y = cq;  // free between two products
      for (int i = 0; i < n; i++) { double s = l->b[i], *c = chol + (long)i * n; for (int k = 0; k < i; k++) s -= c[k] * y[k]; y[i] = s / c[i]; }
      for (int i = n - 1; i >= 0; i--) { double s = y[i] /= chol[(long)i * n + i], *c = chol + (long)i * n; for (int k = 0; k < i; k++) y[k] -= c[k] * s; }
      for (int i = 0; i < n; i++) l->x[i] = y[i];
    } else { for (int i = 0; i < n; i++) l->x[i] = l->w[0] * l->inv[i] * l->b[i]; for (int t = 0; t < 20; t++) { sweep(q, l->w[1]); sweep(q, l->w[1]); sweep(q, l->w[0]); sweep(q, l->w[0]); } sweep(q, l->w[1]); sweep(q, l->w[1]); sweep(q, l->w[0]); }
    return;
  }
  for (int i = 0; i < n; i++) l->x[i] = l->w[0] * l->inv[i] * l->b[i];
  sweep(q, l->w[1]);
  product(q, l->x, l->r);
  Level *c = &L[q + 1];
  for (int i = 0; i < c->nn * 3; i++) c->b[i] = 0;
  for (int i = 0; i < l->nn; i++) { const int *u = l->up + i * 8; float a = (l->b[i * 3] - l->r[i * 3]) * .125f, b = (l->b[i * 3 + 1] - l->r[i * 3 + 1]) * .125f, d = (l->b[i * 3 + 2] - l->r[i * 3 + 2]) * .125f;
    if (!q && fixedNode[i]) continue;
    for (int k = 0; k < 8; k++) { float *t = c->b + u[k] * 3; t[0] += a; t[1] += b; t[2] += d; } }
  cycle(q + 1);
  for (int i = 0; i < l->nn; i++) { const int *u = l->up + i * 8; float a = 0, b = 0, d = 0;
    if (!q && fixedNode[i]) continue;
    for (int k = 0; k < 8; k++) { const float *t = c->x + u[k] * 3; a += t[0]; b += t[1]; d += t[2]; }
    l->x[i * 3] += a * .125f; l->x[i * 3 + 1] += b * .125f; l->x[i * 3 + 2] += d * .125f; }
  sweep(q, l->w[1]); sweep(q, l->w[0]);
}

static double dot(const double *a, const double *b, int n) { double s = 0; for (int i = 0; i < n; i++) s += a[i] * b[i]; return s; }
static double residual;
API double left(void) { return residual; }
// Displacements of one load case, starting from the last ones. Returns the number of steps.
API int solve(int c, double tol, int most) {
  int n = L[0].nn * 3, t; double *u = U[c], *f = F[c];
  holdd(f); holdd(u);
  double ff = dot(f, f, n); if (ff == 0) { for (int i = 0; i < n; i++) u[i] = 0; residual = 0; return 0; }
  productd(u, cr); for (int i = 0; i < n; i++) cr[i] = f[i] - cr[i];
  double rr = dot(cr, cr, n), rz = 0;
  if (rr > ff) { for (int i = 0; i < n; i++) { u[i] = 0; cr[i] = f[i]; } rr = ff; }
  for (t = 0; t < most && rr > tol * tol * ff; t++) {
    float s = 1 / root(rr / n), *b = L[0].b, *z = L[0].x;   // scaled, so single precision is enough
    for (int i = 0; i < n; i++) b[i] = cr[i] * s;
    cycle(0);
    double now = 0, back = 1 / (double)s; for (int i = 0; i < n; i++) now += cr[i] * (cz[i] = z[i] * back);
    double beta = t ? now / rz : 0; rz = now;
    for (int i = 0; i < n; i++) cp[i] = cz[i] + beta * cp[i];
    productd(cp, cq);
    double a = rz / dot(cp, cq, n);
    for (int i = 0; i < n; i++) { u[i] += a * cp[i]; cr[i] -= a * cq[i]; }
    rr = dot(cr, cr, n);
    if (!(rr < 1e300)) return -1;
  }
  residual = root(rr / ff);
  return t;
}
API double work(int c) { return dot(F[c], U[c], L[0].nn * 3); }

/* ---------- optimisation ---------- */
// Density is the design itself. What each element gains is averaged over its neighbours (Sigmund's filter),
// which sets the thinnest member; a second, smaller radius at the end clears the half-solid rim.
static int *near[2], nears[2], *at; static float *far[2];
API int filter(int k, double r) {
  int m = (int)r, n = 2 * m + 1; n *= n * n;
  GET(near[k], int, n * 3); GET(far[k], float, n); nears[k] = 0;
  for (int c = -m; c <= m; c++) for (int b = -m; b <= m; b++) for (int a = -m; a <= m; a++) { double d = r - root(a * a + b * b + c * c); if (d > 1e-6) { int *t = near[k] + nears[k] * 3; t[0] = a; t[1] = b; t[2] = c; far[k][nears[k]++] = d; } }
  if (k) return 0;
  Level *l = L; GET(at, int, l->ne * 3l);
  int q = 0; for (int c = 0; c < l->nz; c++) for (int b = 0; b < l->ny; b++) for (int a = 0; a < l->nx; a++, q++) { int e = l->cell[q]; if (e >= 0) { at[e * 3] = a; at[e * 3 + 1] = b; at[e * 3 + 2] = c; } }
  return 0;
}
static double target;  // volume the free elements may use
API void begin(double share) {
  Level *l = L; double s = 0; int f = 0;
  for (int e = 0; e < l->ne; e++) if (kind[e] == 2) s++; else f++;
  target = big(share * l->ne - s, .001 * f);
  for (int e = 0; e < l->ne; e++) { xp[e] = kind[e] == 2 ? 1 : target / f; dc[e] = 0; }
}
// Adds what one solved load case gains from material in every element.
API void gain(int c, double weight, double p, double soft) {
  Level *l = L; const double *u = U[c];
  for (int e = 0; e < l->ne; e++) {
    double v[24], s = 0; for (int a = 0; a < 8; a++) for (int d = 0; d < 3; d++) v[a * 3 + d] = u[l->en[e * 8 + a] * 3 + d];
    for (int i = 0; i < 24; i++) { double r = 0; for (int j = 0; j < 24; j++) r += KE[i * 24 + j] * v[j]; s += r * v[i]; }
    dc[e] += weight * p * (p == 1 ? 1 : jpow(xp[e], p - 1)) * (1 - soft) * big(s, 0);
  }
}
// Optimality criteria step with filter k. Returns the mean change of the density.
// Own weight: a fuller element also pulls harder. f is the weight a full element puts on each corner.
API void hang(int c, double weight, double f) {
  Level *l = L; const double *u = U[c];
  for (int e = 0; e < l->ne; e++) { double s = 0; for (int a = 0; a < 8; a++) s += u[l->en[e * 8 + a] * 3 + 2]; dc[e] += weight * 2 * f * s; }
}
API float *gains(void) { return dc; }
API double step(double move, int k) {
  Level *l = L;
  for (int e = 0; e < l->ne; e++) {
    int i = at[e * 3], j = at[e * 3 + 1], g = at[e * 3 + 2]; double s = 0, w = 0;
    if (kind[e] == 2) continue;
    for (int t = 0; t < nears[k]; t++) { const int *o = near[k] + t * 3; int a = i + o[0], b = j + o[1], c = g + o[2];
      if (a < 0 || b < 0 || c < 0 || a >= l->nx || b >= l->ny || c >= l->nz) continue;
      int n = l->cell[a + (b + c * l->ny) * l->nx]; if (n < 0) continue;
      w += far[k][t]; s += far[k][t] * xp[n] * dc[n]; }
    tmp[e] = big(s / (w * big(xp[e], .001)), 1e-20);
  }
  double lo = 1e-30, hi = 1e30, moved = 0; int f = 0;
  for (int t = 0; t < 120 && hi / lo > 1 + 1e-7; t++) {
    double m = root(lo) * root(hi), s = 0;
    for (int e = 0; e < l->ne; e++) { if (kind[e] == 2) continue;
      double v = xp[e] * root(tmp[e] / m); v = small(small(1, xp[e] + move), big(big(.001, xp[e] - move), v)); x[e] = v; s += v; }
    if (s > target) lo = m; else hi = m;
  }
  for (int e = 0; e < l->ne; e++) { if (kind[e] != 2) { moved += __builtin_fabs(x[e] - xp[e]); xp[e] = x[e]; f++; } dc[e] = 0; }
  return f ? moved / f : 0;
}
// Von Mises stress at the middle of every element, for E = 1 and cubes of side 1.
API void stress(int c, double nu, float *out) {
  Level *l = L; const double *u = U[c]; double k = 1 / ((1 + nu) * (1 - 2 * nu)), g = .5 / (1 + nu);
  for (int e = 0; e < l->ne; e++) {
    double G[3][3] = {{0}};
    for (int a = 0; a < 8; a++) { const double *q = u + l->en[e * 8 + a] * 3; double s[3] = {CX[a] ? .25 : -.25, CY[a] ? .25 : -.25, CZ[a] ? .25 : -.25}; for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) G[i][j] += q[i] * s[j]; }
    double tr = G[0][0] + G[1][1] + G[2][2], a = k * (nu * tr + (1 - 2 * nu) * G[0][0]), b = k * (nu * tr + (1 - 2 * nu) * G[1][1]), d = k * (nu * tr + (1 - 2 * nu) * G[2][2]);
    double xy = g * (G[0][1] + G[1][0]), yz = g * (G[1][2] + G[2][1]), zx = g * (G[2][0] + G[0][2]);
    out[e] = E[e] * root(.5 * ((a - b) * (a - b) + (b - d) * (b - d) + (d - a) * (d - a)) + 3 * (xy * xy + yz * yz + zx * zx));
  }
}
