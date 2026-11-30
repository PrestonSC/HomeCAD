# retainingWall

A segmental (dry-stacked) wall along a straight line. It runs along +x from x = 0; the exposed face is on the −y side and the retained earth on +y. z = 0 is the ground at the foot (the assembly's placement sets where that is on the site).

- Courses are in running bond, set back `setbackPerCourse` each (so the face leans into the hill).
- The lowest `buriedCourses` are below the ground, and the bottom of the wall **steps with the terrain**: the ground along the foot is sampled and each unit sits at least that many courses below it. The top stays level at `height`.
- Behind it: a compacted `base` (bulk), `drain` rock (bulk) with a perforated `pipe` and `fabric` (coverage), and `geogrid` layers every other course on walls over 3 ft (coverage, reaching back 0.6 of the height, at least 3 ft).
- **Check:** the largest height above the ground at the foot over `engineerAbove` (4 ft) gives `RETAINING_ENGINEER_REQUIRED`.
- Massing shows one block per course.

Role keys: `course/<n>/unit/<i>` and `course/<n>/cut/<i>` (n counts courses from the ground up, a buried course is negative), `cap/<i>`, `base`, `drain`, `pipe/<i>`, `fabric`, `geogrid/<n>`.

`followGround: false` keeps the foot at the origin's level instead of the terrain, for a wall holding a bank back from something flat (a pool).

Not done: curved or stepped-in-plan walls (straight only), corners, wall tops that follow the high-side grade.
