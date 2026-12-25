---
title: Project Gauss
subtitle: Status report for the third quarter
author: Ada Example
date: 28 November 2026
abstract: |
  The project computed the integrals it set out to compute, two weeks ahead of plan. This report
  collects the results (@tbl-milestones), the open questions and the plan for the next quarter.
  The fields at the top form the title page; switch it off, number the sections or start each one on
  a new page in the **Style** panel.
---

## Background

The integral of $f(x) = e^{-x^2}$ over the real line is one of the most frequently encountered
integrals in analysis, probability and mathematical physics. Its value is famously

$$\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}.$$ {#eq-gauss}

## Results

### Milestones

::: {.table #tbl-milestones}
Milestones of the quarter, planned and reached.

| Milestone | Planned | Reached |
|---|---|---|
| One-dimensional case | July | July |
| Linear term in the exponent | August | August |
| Many dimensions | October | September |
:::

### The multivariate case

For a symmetric positive definite matrix $A$, the integral factorises in the eigenbasis of $A$:

$$\int_{\mathbb{R}^n} e^{-x^\top A x}\,d^n x = \frac{\pi^{n/2}}{\sqrt{\det A}}.$$

This reduces to @eq-gauss for $n = 1$ and $A = 1$.[^check] The numerical check used the following function:

[^check]: The check compared against adaptive quadrature to a relative error of $10^{-12}$.

```python
def gaussian(x, a=1.0):
    return math.exp(-a * x ** 2)
```

## Next quarter {#sec-next}

::: note
The milestones in @tbl-milestones are on track; the items below replace the original plan.
:::

- Extend the results to complex $A$ with positive definite real part.
- Write up the surface area of the unit sphere, $|S^{n-1}| = 2\pi^{n/2}/\Gamma(n/2)$.
- Review the code with the numerics group.
