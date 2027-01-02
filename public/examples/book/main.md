---
title: Random Walks and Diffusion
subtitle: Lecture notes
author:
  name: Your Name
  affiliation: Your Institute
date: November 2026
abstract: |
  A particle that jumps left or right at random spreads out with the square root of time. These notes derive this from the steps of the walk and then from the diffusion equation, and show that both agree.
---

## Preface {.unnumbered}

Every heading of the top level begins a chapter. This one has the class *unnumbered*, so it has no number. The table of contents, the running headers and the numbers of the pages are made from the text.

For a file that is read on a screen, switch off *Left and right pages* in the **Style** panel: the empty pages go away, and the margins are the same on every page.

## The random walk {#sec-walk}

### The model

A particle starts at $x = 0$. In every step of duration $\tau$ it jumps by $+a$ or $-a$, with probability $\tfrac12$ each and independent of all steps before.

### Mean and variance {#sec-variance}

::: {.theorem #thm-variance}
After $N$ steps, $\langle x \rangle = 0$ and $\langle x^2 \rangle = N a^2$.
:::

::: proof
The position is the sum of the steps, $x = \sum_i s_i$ with $s_i = \pm a$. The mean of each step is zero. As the steps are independent, $\langle s_i s_j \rangle = 0$ for $i \neq j$, so that only the $N$ terms $\langle s_i^2 \rangle = a^2$ remain.
:::

The width of the distribution thus grows as

$$
\sqrt{\langle x^2 \rangle} = a \sqrt{N},
$$ {#eq-width}

and not as $N$. A walk can be simulated in a few lines:

```python
import random

def walk(steps, a=1):
    return sum(random.choice((-a, a)) for _ in range(steps))

squares = [walk(100) ** 2 for _ in range(10_000)]
print(sum(squares) / len(squares))  # close to 100
```

## Diffusion {#sec-diffusion}

### From the walk to an equation

Let $P(x, t)$ be the probability to find the particle of @sec-walk at $x$. It came from the left or from the right:

$$
P(x, t + \tau) = \tfrac12 P(x - a, t) + \tfrac12 P(x + a, t).
$$ {#eq-master}

Expand @eq-master to first order in $\tau$ and to second order in $a$. The result is the diffusion equation

$$
\frac{\partial P}{\partial t} = D\, \frac{\partial^2 P}{\partial x^2}, \qquad D = \frac{a^2}{2\tau}.
$$ {#eq-diffusion}

### Its solution

For a particle that starts at the origin, @eq-diffusion is solved by

$$
P(x, t) = \frac{1}{\sqrt{4\pi D t}}\, \exp\!\left( -\frac{x^2}{4 D t} \right).
$$ {#eq-solution}

Its variance is $2Dt = a^2 t / \tau$, as @sec-gauss shows. With $N = t / \tau$ steps this is $N a^2$, in agreement with @thm-variance.

## The variance of a Gaussian {#sec-gauss .appendix}

A chapter with the class *appendix* has a letter. For $\alpha > 0$,

$$
\int_{-\infty}^{\infty} e^{-\alpha x^2}\, dx = \sqrt{\frac{\pi}{\alpha}}.
$$ {#eq-gauss}

The derivative of @eq-gauss with respect to $\alpha$ is

$$
\int_{-\infty}^{\infty} x^2 e^{-\alpha x^2}\, dx = \frac{1}{2\alpha} \sqrt{\frac{\pi}{\alpha}},
$$

so that $\langle x^2 \rangle = 1 / (2\alpha)$. In @eq-solution, $\alpha = 1 / (4Dt)$, and therefore $\langle x^2 \rangle = 2Dt$.
