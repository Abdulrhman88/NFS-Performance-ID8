# Top performance
Top performance by the only option

0.1.1 • MGU Store source for ID7 and ID8. Experimental, untested on hardware.
Derived from the supplied cauliflowermossgrape/idrive7-apps kit and M Vitals 2.28.19 under MIT (see LICENSE). TOP artwork supplied by the project owner. No Proven code or MHD integration.

Use the repository root containing mgu-repo.json as the source. The Store needs the BMW oap-sdk from the target head unit and dependencies listed in app.json. No BMW SDK or installable package is included.

## Local simulation
Run from the source root with Python 3 and Node.js installed.

    python3 kit/tools/build.py --preview-only top_performance
    node kit/tools/preview.js dist/top_performance frames render BTN_PAGE BTN_PAGE BTN_PAGE BTN_PAGE
    node kit/tools/preview.js dist/top_performance offline --set demo=off wait=4 render

The simulator forces demo mode unless overridden. The app defaults to Demo data = Never. Street shows speed, gear, rpm, positive boost in PSI, power, torque, oil, coolant and ambient temperatures. Thermals, Fuel & ignition and Chassis are M Vitals pages. Intake is on Fuel & ignition. Street dials can be turned off for the original bar view. Track follows Street and includes shift lights, engine speed, speed, gear and thermal traces. The TOP logo appears for 1.4 seconds on launch. Tap a tab to skip it or disable Start-up logo in settings. Peak markers are off by default.

## First test
Park securely. Verify Demo is off. Check RPM against the instrument cluster, confirm that missing readings show dashes and compare boost with a trusted reference. M Vitals FES scaling is provisional. The app uses the original vehicle signal and diagnostic logic. Some signals may be unavailable. Never use this for safety decisions or tuning. Check that the reverse camera retains priority and the app resumes after leaving it.
