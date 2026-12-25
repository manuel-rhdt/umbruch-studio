---
title: Problem Sheet 3
subtitle: Damped Oscillations
course: Classical Mechanics
author: Your Name
date: 28 November 2026
due: 5 December 2026, before the lecture
---

The solutions are in this document, too: switch on *Show the solutions* in the **Style** panel.

::: {.exercise #exr-damped title="The damped oscillator" points=4}
The displacement $x(t)$ of a damped oscillator obeys

$$
\ddot x + 2\gamma \dot x + \omega_0^2 x = 0, \qquad \gamma, \omega_0 > 0.
$$ {#eq-motion}

1. Show that $x(t) = e^{\lambda t}$ solves @eq-motion exactly if $\lambda = -\gamma \pm \sqrt{\gamma^2 - \omega_0^2}$.
2. Let $\gamma < \omega_0$. Find the solution with $x(0) = x_0$ and $\dot x(0) = 0$.
:::

::: solution
1. With $x = e^{\lambda t}$, @eq-motion becomes $(\lambda^2 + 2\gamma\lambda + \omega_0^2)\, e^{\lambda t} = 0$. The exponential is never zero, so the bracket is, and its roots are the given $\lambda$.
2. With $\omega = \sqrt{\omega_0^2 - \gamma^2}$ the real solutions are $e^{-\gamma t}(A \cos \omega t + B \sin \omega t)$. The initial conditions give $A = x_0$ and $B = x_0 \gamma / \omega$, thus
   $$
   x(t) = x_0\, e^{-\gamma t} \left( \cos \omega t + \frac{\gamma}{\omega} \sin \omega t \right).
   $$
:::

::: {.exercise title="Loss of energy" points=2}
Let $\gamma \ll \omega_0$ in @exr-damped. Which fraction of its energy does the oscillator lose in one period, to first order in $\gamma / \omega_0$?
:::

::: solution
The energy goes with the square of the amplitude, so it falls as $e^{-2\gamma t}$. In a period $T \approx 2\pi / \omega_0$ the fraction $1 - e^{-2\gamma T} \approx 4\pi\gamma / \omega_0$ is lost.
:::

::: {.exercise title="Numerical solution" points=4}
Complete the program, which solves @eq-motion step by step, and compare the result at $t = 10$ with that of @exr-damped.

```python
gamma, omega0 = 0.1, 1.0
x, v, dt = 1.0, 0.0, 0.001
for step in range(10_000):
    v += ...
    x += v * dt
```
:::

::: solution
The missing term is the acceleration times the time step, `(-2 * gamma * v - omega0**2 * x) * dt`. The result agrees with the exact $x(10) \approx -0.337$ up to an error of the order of the time step.
:::
