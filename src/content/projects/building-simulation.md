---
title: "Building Simulation"
draft: false
order: 3
type: "Academic"
category: "Design Tech"
year: "2026"
subtitle: "Testing design decisions with ventilation, daylight and energy simulation."
instructor: "Ryan Otterson"
team: "Andrea Malta, Hannah Su"
location: "Boston, MA, USA"
cover: "/uploads/building-simulation-cover-stepped-se.jpg"
gallery:
  - "/uploads/building-simulation-massing-context.jpg"
  - "/uploads/building-simulation-diagram-baseline.jpg"
  - "/uploads/building-simulation-diagram-lean.jpg"
  - "/uploads/building-simulation-diagram-stepped.jpg"
  - "/uploads/building-simulation-diagram-stepped-se.jpg"
  - "/uploads/building-simulation-diagram-low.jpg"
---

Good intentions do not always make a well-performing building, and rules of thumb often fail. SCI 6125 Building Simulation, at Harvard GSD, asks designers to build a simplified model of a building, use it to predict how the building behaves, and let the result change the design. The course works through three kinds of simulation: natural ventilation with computational fluid dynamics, daylight, and thermal and energy analysis. This page follows two group projects and the homework that led up to them.

## Project 1: Villa Savoye, natural ventilation

The first project is a CFD study of Le Corbusier's Villa Savoye in Poissy, France, made with Andrea Malta and Hannah Su. We read a year of weather data for Paris Orly first. The strongest winds come from the west, calm hours are only 1.5% of the year, and the mean wind speed is 3.85 m/s, so wind is there for most of the year. We filtered for hours between 14 and 26 °C to find the comfortable ones, which cluster on summer afternoons from April to October.

We then ran the building in FloVENT under the prevailing wind. On the first floor, air passes almost freely. On the second floor, the floor we studied, air enters on the wind-facing side and slows to near stagnation across most of the interior, and the leeward side sits in a wide, slow wake.

![Wind speed in the existing first and second floors, and in the redesign of the second floor](../../assets/uploads/building-simulation-villa-savoye-cfd.jpg)

The brief fixes the total opening area, so we looked for the smallest change that would still move air. The redesign closes one window in an exterior wall and opens a small window in a bedroom's interior wall. Air that used to stall behind that wall now has a way through, so the room at the top left moves faster and there is less still air inside. We simulated several other iterations as well. Each plot has its own colour scale, so we compared the patterns of flow and not the speeds, and the change is a modest one.

## Project 2: a Boston office tower, form and glass

The second project, with Andrea Malta, asks how much form and facade can change the energy a building uses. The site is in Boston, and we started with the climate at Logan airport: the cold hours dominate the year, so heating matters most. Solar energy peaks from May to August, the winter sun sits low at about 24° at noon, and the wind comes mainly from the west and northwest.

![Boston wind rose and sun path](../../assets/uploads/building-simulation-boston-climate.jpg)

We designed five options for the same floor area and programme. The baseline is a slim 12-storey slab with about 90% glass and no shading. The low-performance option is a thin U-shaped plan that is also almost all glass. Three high-performance options pack the same floor area into eight deeper storeys and cut the glass to about 35% on the south, under overhangs and fins, and about 10% on the east and west. **A, Lean** tilts the slab south by 0.3 m a floor. **B, Stepped** steps the south side back 2 m a floor, which gives every storey a terrace. **C, Stepped SE** steps back 1.5 m a floor on both the south and the east, to catch the winter sun and cut the low morning sun.

![The five designs and their annual site energy use](../../assets/uploads/building-simulation-five-designs.jpg)

We simulated each design for a full year in EnergyPlus and compared site energy use intensity (EUI) and operational CO2.

| Design | Site EUI (kWh/m²) | CO2 (kg/m²) | EUI against baseline |
| --- | --- | --- | --- |
| Low performance | 147.9 | 68.1 | +18.1% |
| Baseline | 125.2 | 61.0 | |
| A, Lean | 118.1 | 57.5 | −5.7% |
| B, Stepped | 117.2 | 57.2 | −6.4% |
| C, Stepped SE | 116.8 | 57.1 | −6.7% |

Boston made us rethink the glass. We began with the idea that south glazing is free winter heat, but heating is 37 to 43% of every design's energy, and extra glass never lowered it because the glazing blocks much of the sun. It only added cooling in summer. In the three high-performance designs, cooling fell by about 40% and heating by 5 to 7% per square metre. The thin-winged low-performance design needs about 38% more heating than the baseline.

We held the wall, roof and HVAC settings constant, so every difference comes from shape and glass. Lighting and equipment are fixed loads and make up about half of every design's energy, which is why our best design is 6.7% better and not 30%. CO2 followed EUI almost exactly, at 0.46 to 0.49 kg per kWh, because every run uses the same fuel mix. The envelope and fuel changes listed on our design sheets, such as triple glazing, thermal mass and electric heating, are what we would simulate next, since we expect them to move carbon most.

## Homework

Homework 1 compared where to place the windward and leeward openings of a room in FloVENT. The best of the three options, with a windward opening at z = 80 and a leeward opening at z = 110, gave the strongest stream of air across the room and into the courtyard. Homework 2 compared three designs for daylight autonomy, mean illuminance and heat transfer in a Grasshopper model.

Homework 3 used ClimateStudio to improve a heating-dominated building one study at a time. A glazing upgrade did the most: replacing leaky double glazing with triple glazing cut site EUI from 187.7 to 128.0 kWh/m², about 32%. A heavier envelope assembly brought it to 119.4, and smaller windows on the north, east and west with larger shaded south windows reached 111. A final study added a high-thermal-mass concrete floor and natural ventilation, which held site EUI at 103.3 kWh/m². The carbon changed with the electricity grid, from 15.5 kg/m² with Vermont's grid, to 33.3 with Massachusetts's, to 68.3 with Wyoming's coal-heavy grid.
