# PracticeUtils - Development

This project contains the development environment and compilation pipeline for PracticeUtils.

All development happens inside Visual Studio Code, no need for Hammer. We use TypeScript and compile it to JavaScript, then compile that to ValveJavaScript using the `resourcecompiler.exe` provided by Valve. 

## Installation

1. Place the `practiceutils` folder inside `Counter-Strike Global Offensive\content\csgo\cfg` (or clone it there with Git). 
   *(You can find this directory by opening the CS2 properties in Steam).*

   <img width="836" height="597" alt="Screenshot 2026-11-15 195652" src="https://github.com/user-attachments/assets/7cfa5381-5cc1-4bf8-b85c-d80ca797b61e" />
2. Open the entire `practiceutils` folder in Visual Studio Code.
3. Install the recommended VS Code extensions:
   - `local-cs2-tools.cs2-panorama-css-validator`  -  Adds completion suggestions and valdation to cs2's custom panorama css properties.
   - `mario-morales-ortega.cs2-cfg-syntax`  -  Adds syntax highlighting for cs2's `.cfg`-files.
   - `condor304.task-buttons`  -  Adds an dedicated **Compile** button.

## Compilation

Use the **Compile** button in the bottom left corner of VS Code to compile the script.

<img width="410" height="131" alt="Screenshot 2026-11-15 201722" src="https://github.com/user-attachments/assets/28e1c447-5de6-4539-898c-681681de0bef" />

The compilation pipeline is:

| Source | Intermediate | Output |
| --- | --- | --- |
| `practiceutils.ts` | `practiceutils.js` | `practiceutils.vjs_c` |
| `practiceutils.xml` | — | `practiceutils.vxml_c` |
| `practiceutils.css` | — | `practiceutils.vcss_c` |
| `<sound>.mp3` | — | `<sound>.vsnd_x` |

The `resourcecompiler.exe` then automatically mirrows the compiled files from the `content` directory into the `game` directory:
`Counter-Strike Global Offensive\content\csgo\cfg\practiceutils` 🡆 `Counter-Strike Global Offensive\game\csgo\cfg\practiceutils`

## Important Note

After every recompile, you have to relaunch the game for the changes to take effect. Valve caches the script files when they are initially loaded.
