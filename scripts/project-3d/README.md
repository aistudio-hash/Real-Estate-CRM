# Illustrative 3D project films

`render.py` builds four invented developments (tower, high-rises, villas, township) in Blender and renders the 8-second camera
loops that `ProjectCover` shows on project cards and the project page. The app itself only plays the finished files in
`apps/admin/src/assets/project-3d`; nothing here runs in the build.

```bash
uv venv -p 3.13 bl && uv pip install -p bl bpy
for k in tower highrise villas township; do
  bl/bin/python scripts/project-3d/render.py $k frames
  ffmpeg -y -framerate 24 -i frames/$k/%04d.png -c:v libx264 -preset slow -crf 25 -pix_fmt yuv420p -movflags +faststart -an \
    apps/admin/src/assets/project-3d/$k.mp4
  ffmpeg -y -i frames/$k/0001.png -q:v 3 apps/admin/src/assets/project-3d/$k.jpg
done
```

A full render takes roughly an hour on four CPU cores. The buildings are not the real projects: keep the "Illustrative 3D" label.
To show a real project, replace its film with one made from the architect's model and point `ownFilm` at it.
