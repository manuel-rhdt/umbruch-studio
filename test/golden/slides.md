---
title: The Gaussian Integral
subtitle: How to solve it with a second dimension
author:
  name: Your Name
  affiliation: Your Institute
date: 28 November 2026
---

## The problem

The function $e^{-x^2}$ has no elementary antiderivative, but its integral over the real line is known:

$$
I = \int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$ {#eq-gauss}

- It normalises the normal distribution.
- It is the base case of the path integrals of physics.

## The trick

Square it, and read the product as an integral over the plane:

$$
I^2 = \int_{\mathbb{R}^2} e^{-(x^2 + y^2)}\,dx\,dy
    = \int_0^{2\pi}\!\!\int_0^{\infty} e^{-r^2}\, r\,dr\,d\varphi = \pi
$$

In polar coordinates the factor $r$ makes the inner integral elementary: it is $\tfrac12$.

::: {.theorem title="Scaling"}
For every $a > 0$ we have $\int_{-\infty}^{\infty} e^{-a x^2}\,dx = \sqrt{\pi / a}$.
:::

## A numerical check

:::: columns
::: column
The trapezoidal rule on $[-5, 5]$ converges very fast, since all derivatives of the integrand are tiny at both ends.

| Points | Error |
|-------:|------:|
| 10     | 2 · 10⁻⁴ |
| 20     | 7 · 10⁻¹² |
:::
::: column
```python
from math import exp, pi, sqrt

def integral(n, a=-5, b=5):
    h = (b - a) / n
    f = lambda x: exp(-x * x)
    s = (f(a) + f(b)) / 2
    for i in range(1, n):
        s += f(a + i * h)
    return h * s

print(integral(20) - sqrt(pi))
```
:::
::::

## How these slides are written

- Every heading of the top level starts a slide, and a line with three dashes starts one without a title.
- The class *section* makes a slide of a heading alone, to divide the talk.
- Blocks with the class *column*, inside of one with the class *columns*, stand side by side.
- What does not fit goes on to the next page.

Choose another template in the **Style** panel, and the talk becomes a handout.
