# Trial: the boot camp on a virtual Android phone

A trial on a branch of its own; nothing here merges. The workflow `phone-trial.yml` starts an Android phone on a free GitHub runner, and `phone.mjs` drives Chrome on it:

1. the live site's first page, not signed in;
2. the page from this branch with stand-ins for the site's answers: sign in, home, a group's path;
3. speech synthesis: which voices there are, and whether sound comes out;
4. recorded speech played into the phone's microphone, and whether a page hears it;
5. Mute after speaking, with the site's own relay and a stand-in for the speech model.

The pictures, the sound and `results.json` are in the run's `phone-trial` artifact. It uses no secret and makes no paid call.
