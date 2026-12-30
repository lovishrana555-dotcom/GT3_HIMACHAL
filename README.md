# GT3 RS Himachal

A 3D driving game in the browser: a Himalayan hill road, in three.js with Rapier physics. An AI experiment by [Lovish Rana](https://lovishrana1.framer.website/).

![The car on the road, under prayer flags](assets/cover.webp)

**Play it: https://gt3-himachal.vercel.app/**

## Run it

There is no build step. Run `npm start` and open http://localhost:8080. On Vercel, import this repository and press Deploy: `vercel.json` has the settings, and every push to `main` updates the site.

## Where things are

- `js/road.js`: the road's line, height, potholes, speed breakers and surface types. Start here to change the drive.
- `js/land.js`: the height grid. `js/scenery.js`: terrain materials, trees, grass, rocks, water. `js/atmosphere.js`: sun, sky, haze, time of day.
- `js/street.js`: signs, barriers, buildings. `js/traffic.js`: how everyone else drives. `js/animals.js`: cows, sheep, dogs, birds (sculpted by `tools/make-animals.mjs`).
- `js/inspect.js`: looking over the car, its engine and cabin.
- `js/rides.js`: every vehicle you can get into, with its speeds, weights and colours. `js/fleet.js`: how they look, in three levels of detail. `js/getin.js`: opening the door, climbing in, sitting, getting out.
- `js/people.js`: the figures and their clothes. `js/body.js`: walking, running, jumping, reaching. `js/walker.js`: you on foot. `js/crowd.js`: drivers and villagers.
- `js/gait.js`: how people walk, jog and run, averaged from 138 recorded strides; made by `tools/gait/` (`build.py`) from the Carnegie Mellon motion-capture library.
- `tools/coach/`: the scripts that model the thirteen Indian vehicles and the people (`npm i three three-mesh-bvh meshoptimizer`, then `node bake.mjs all`, `node collect.mjs`, `node people.mjs`). All original designs with invented names.
- `js/vehicle.js`: how a vehicle drives. `node tools/road-test.mjs` checks the road and drives it without graphics.

## Credits

Car model: "Porsche GT3 RS" by Black Snow (https://sketchfab.com/3d-models/porsche-gt3-rs-e738eae819c34d19a31dd066c45e0f3d), CC BY 4.0, simplified and re-materialed.
Fan-made, not affiliated with Porsche.

Walking and running: the data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

Music: "Pahadi Safar", an original piece written and synthesised by `tools/make-music.py` (no samples, recordings or existing melodies). `js/music.js` plays it.

Leaf photos: [EZ-Tree](https://github.com/dgreenheck/ez-tree) (MIT). Bark: [ambientCG](https://ambientcg.com) (CC0). Font: Mukta (OFL). Libraries: three.js (MIT), Rapier (Apache 2.0). Their licences are in `licenses/`.
