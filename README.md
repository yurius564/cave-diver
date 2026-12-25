# Cave Diver
A pixel-art cave game for the browser, on PC and phone. Go down, choose what is worth carrying, get back up before your air runs out, and bring home the core from the lowest layer.

**[Play](https://yurius564.github.io/cave-diver/)**

## The game
- **Nine layers**, each with its own rock, light and dangers. Every new cave is different.
- **Finds with habits**: glass breaks on a drop, cork floats, ice melts, iron sinks. What you carry changes the way home.
- **House and forge**: sell an ore for coins, or keep it to make equipment.
- **Fires**: each one gives air and mends a heart once per dive. With the lift you can ride back down to the fires you lit.
- Fainting costs only the dive: equipment stays, and the pack waits where you fell.

## Controls
| Key | What it does |
|---|---|
| `A` `D` or `←` `→` | walk |
| `Space` | jump |
| `W` `S` or `↑` `↓` | climb and swim |
| `E` | take a find, hang a rope, use the camp |
| `X` | put something down |
| `M` | map |
| `Esc` or `P` | pause |
| `N` | sound on and off |

On a phone: move with the pad on the left, rope and jump are on the right.

## Development
Plain JavaScript with no build step: open `index.html` in a browser. `sh tests/all.sh` runs the tests and needs Node.
