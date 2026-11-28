import type { ImageSourcePropType } from 'react-native';

/**
 * 3D 기기 그림 묶음. Metro는 require 경로가 글자 그대로여야 파일을 앱에 넣어 주므로 하나씩 적는다.
 * 만드는 법과 번호의 뜻은 logic/hero.ts와 docs/3D_기기_그림_만드는_법.md에 있다.
 */

/** 한 바퀴 돌리기 16장(22.5도 간격) */
export const TURN_SOURCES: ImageSourcePropType[] = [
  require('../../assets/hero/turn/turn-00.jpg'),
  require('../../assets/hero/turn/turn-01.jpg'),
  require('../../assets/hero/turn/turn-02.jpg'),
  require('../../assets/hero/turn/turn-03.jpg'),
  require('../../assets/hero/turn/turn-04.jpg'),
  require('../../assets/hero/turn/turn-05.jpg'),
  require('../../assets/hero/turn/turn-06.jpg'),
  require('../../assets/hero/turn/turn-07.jpg'),
  require('../../assets/hero/turn/turn-08.jpg'),
  require('../../assets/hero/turn/turn-09.jpg'),
  require('../../assets/hero/turn/turn-10.jpg'),
  require('../../assets/hero/turn/turn-11.jpg'),
  require('../../assets/hero/turn/turn-12.jpg'),
  require('../../assets/hero/turn/turn-13.jpg'),
  require('../../assets/hero/turn/turn-14.jpg'),
  require('../../assets/hero/turn/turn-15.jpg'),
];

/** 서보가 0°에서 30°까지 움직이는 8장 */
export const MOVE_SOURCES: ImageSourcePropType[] = [
  require('../../assets/hero/move/move-00.jpg'),
  require('../../assets/hero/move/move-01.jpg'),
  require('../../assets/hero/move/move-02.jpg'),
  require('../../assets/hero/move/move-03.jpg'),
  require('../../assets/hero/move/move-04.jpg'),
  require('../../assets/hero/move/move-05.jpg'),
  require('../../assets/hero/move/move-06.jpg'),
  require('../../assets/hero/move/move-07.jpg'),
];

/** 그림 한 장의 가로:세로 비율 (620 × 380 px) */
export const FRAME_ASPECT = 620 / 380;
