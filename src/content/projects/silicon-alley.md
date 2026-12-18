---
title: "Silicon Alley"
draft: false
order: 2
type: "Academic"
instructor: "Panagiotis Michalatos"
team: "Anantha Padmanabhan Vijayakumar Sangeetha, Yejin Joe, Saiwen Xu"
category: "Design Tech"
year: "2026"
subtitle: "Translating between circuits and cities with machines."
location: "Cambridge, MA, USA"
cover: "/uploads/silicon-alley-assembling-the-city.gif"
gallery:
  - "/uploads/silicon-alley-cover-marais.jpg"
  - "/uploads/silicon-alley-target-marais.jpg"
  - "/uploads/silicon-alley-marais-in-grey.jpg"
  - "/uploads/silicon-alley-shibuya.jpg"
  - "/uploads/silicon-alley-colour-mix.jpg"
  - "/uploads/silicon-alley-circuit-from-cities.jpg"
  - "/uploads/silicon-alley-circuit-city-hub.jpg"
  - "/uploads/silicon-alley-circuit-city-new-york.jpg"
---

A city plan and a circuit board are both drawings made to scale, full of lines that carry something from one place to another. Silicon Alley takes that resemblance literally. Using only found images, with nothing drawn by hand, it rebuilds a city out of fragments of circuit boards, and then a circuit board out of fragments of cities. Made for SCI 6492 Quantitative Aesthetics at Harvard GSD.

## Fragment assembly

An aerial photograph of the Marais in Paris is cut into a grid of cells. Boards from four decades, from sparse 1970s parts to dense modern ones, are cut into small windows, and each window is turned to face every direction. Every piece is described by which way its lines run, how light it is, what two image classifiers say it is, and how a DINO embedding says it looks. Each cell then takes the window that fits best, neighbours are re-chosen so they meet well, and the edges are faded. The work is done in grey, because colour would decide everything, and the boards' own colour comes back last.

![Fragment assembly: windows are chosen, turned, blended and held to the plan, then colour returns](../../assets/uploads/silicon-alley-fragment-assembly.gif)

## Follow the line

Every patch has a grain, the way its lines run. A fragment fits when its traces run along the street under it. A piece that fights the street reads as noise, and a piece that follows it reads as city. Direction did the most work of anything we tried, though direction alone gives clean lines and no depth, so tone is kept as well.

![Searching for the turn at which a fragment's grain matches the street](../../assets/uploads/silicon-alley-follow-the-line.gif)

## Turn it to fit: rotation invariance

A fragment can lie at any angle and still has to read as itself. A resistor is a resistor from any side, so both classifiers were trained on grey patches turned at random angles, and a turned piece is read like an upright one. The machine looks at each piece four ways, a quarter turn at a time, and keeps the view that matches best. Letting a piece lie at any angle gave it far more to work with.

![One fragment turned all the way round under a fixed square](../../assets/uploads/silicon-alley-turn-it-to-fit.gif)

The classifiers also name what they see, in ten words we chose: capacitor, chip, connections, LED and resistor on the board side, and high-rise, highway, informal, square and suburb on the city side. These words are a point of view, not a judgment. They guide the choice, and the eye makes the final call.

## Soften the seam: edge blending

Seams are where the machine shows through. Neighbouring cells share a little overlap, and a narrow feather, together with a search for the quietest join, lets them meet without ghosting. With no fade the seam is a hard edge, so we settled on a narrow, soft one that makes a patchwork read as a single image.

![The cells as placed, then the same cells with the seams blended](../../assets/uploads/silicon-alley-soften-the-seam.gif)

## Whose eye

A number can say a seam is smooth, but it cannot say a city looks right. So each of us looked at five candidates side by side and chose a favourite and a worst. We agreed most on what fails: random placement was almost always the first to go, and turned pieces with the seams joined were chosen again and again. Taste differed on the rest, so each of us trained a small taste model on our own choices and used the three together to decide between layouts.

## From city to circuit, and a city planned as a circuit

The same moves work in reverse. A Sinclair ZX Spectrum, an Atari 2600 and a Game Boy Color are each rebuilt from fragments of city aerials, turned to fit the board and keeping each aerial's own colour.

The project then asks what would happen if a city were planned the way a board is routed. On a board, two traces that cross are a short, so the plan only branches: every junction is a T, nothing crosses, and streets run in a few set directions. Blocks become parts, such as resistors, capacitors, chips, connectors and LEDs. Three designed plans and seven real cities, Barcelona, New York, Chicago, Amsterdam, Vienna, Tokyo and Paris, are built in 3D from the matched fragments, and a Logic view marks every T and every crossing. A board never crosses itself, while a city crosses everywhere.

## What remains

The result is only as good as the grey. Streets are chains of fragments whose seams agree, but a street does not yet run through whole. The classifier is a bias and not a judge, and it sometimes confuses informal with suburb. The material is small, a handful of city plans and a modest library of boards, and fragments are only turned and toned, never redrawn.

The full process, with interactive steps for each move, is at [ap-17-11.github.io/silicon-alley](https://ap-17-11.github.io/silicon-alley/).
