Badge icons
===========

Put your own pictures here, then list them in index.json.

Form 1: a list of files. The type comes from the file name.

  ["server.png", "router.png", "switch-white.png", "rack_cabinet.svg"]

  server.png        -> type "server"
  switch-white.png  -> type "switch"
  rack_cabinet.svg  -> not a type, so it shows as "rack_cabinet"

  The part before the first -, _ or space is tried as a type. A name that is
  not one of the 25 types still shows in the list, under "Your icons".

Form 2: a map, when you want to choose the name yourself.

  { "server": "my-server-icon.png", "printer": "printer.svg" }

PNG, SVG or WebP. 64 x 64 or 128 x 128 px is the useful size. A picture with a
transparent background sits best on a badge plate.

The pack as shipped has one example: printer.svg, drawn for NetCraft. Replace
it with your own printer picture, or remove it from index.json.

Where to get icons
------------------
Flaticon, The Noun Project, Icons8, Material Icons, Font Awesome and similar
sites have network and computer icons. Most are free to use only with their
licence, and many need a credit line; some need a paid plan. Read the licence
on the icon page before you put a file here, and keep the credit with your copy
of NetCraft.

After you change index.json, reload the page. The pack is read once per visit.
