# Perfect Dice 업데이트 내역

현재 앱 버전은 **v1.4.1**입니다. 최신 실행본과 전체 프로젝트는 [실행용 HTML](dist/index.html) · [소스 ZIP](https://github.com/harok7054-gif/Perfect-Dice/archive/refs/heads/main.zip) · [실행 및 개발 안내](README.md)에서 받을 수 있습니다. 이전 버전의 링크는 해당 시점의 커밋에 고정되어 있습니다.

## v1.4.1 · 요트 트레이 벽과 점수 선택 · 2026-12-07

- 요트 트레이의 벽을 25.6 mm로 높이고 주사위 한 변을 10% 줄였습니다. 높은 투척과 모서리 충돌에서도 주사위가 펠트 안쪽으로 튕깁니다.
- 기울어진 주사위는 빈 공간 쪽으로 살짝 움직여 눈을 다시 읽습니다. 그동안 이미 판독된 주사위와 보관한 주사위는 자리를 지킵니다.
- 점수표에 ✓ 기록 완료, + 선택 가능, ● 선택 중을 표시합니다. 기록한 0점도 같은 방식으로 구별할 수 있습니다.

## v1.4.0 · 요트 테이블과 물리 컵 · 2026-12-03

- 나뭇결이 흐르는 테이블에서 왼쪽 종이 점수표와 오른쪽 붉은 펠트 트레이를 한눈에 볼 수 있게 배치했습니다. 세로 모바일에서는 트레이 아래로 점수표가 이어집니다.
- 속이 열린 검은 컵에 주사위 다섯 개가 담긴 상태로 시작합니다. 컵의 안쪽 벽과 바닥이 주사위와 실제로 충돌하고, 같은 강체가 입구를 통과하여 펠트 위에 떨어집니다.
- 펠트 위 주사위를 누르면 트레이 상단의 다섯 보관 홈 중 자기 자리로 이동합니다. 홈을 다시 누르면 풀리고 다음 투척에는 보관하지 않은 주사위만 담깁니다.
- 컵의 울림과 주사위끼리의 충돌음, 펠트 위에서 느려지는 굴림음을 실제 충돌과 회전 속도에 연동했습니다. 컵과 주사위가 오른쪽 위 조명에 맞는 그림자를 드리웁니다.

[실행 HTML](https://github.com/harok7054-gif/Perfect-Dice/blob/98278e446c5b37624d746d5116bfe7c8c4889352/dist/index.html) · [소스 ZIP](https://github.com/harok7054-gif/Perfect-Dice/archive/98278e446c5b37624d746d5116bfe7c8c4889352.zip)

## 2026-12-03 · 배포 파일과 문서 정리

README 첫 화면에 실행용 HTML, 전체 소스 ZIP, 편집용 HTML과 빌드 절차를 모았습니다. 이번 문서 정리의 기준인 v1.3.0 실행 파일의 SHA-256은 `5ef902925ba51cde78c66f73ed0a6398a9b5acacf7963e9f0ccd9ae6c66030f6`입니다.

## v1.3.0 · 요트 다이스 · 2026-12-03

- 스튜디오의 시작·초기화 조합을 불투명 플라스틱, 아쿠아, 중간 모서리, 1개, 네오프렌 바닥으로 변경했습니다.
- 요트 화면과 별도 창 입장을 추가했습니다. 입장 직전 주사위 한 알의 재질·색·모서리·크기가 게임의 다섯 개 모두에 적용됩니다.
- 검은 트레이와 붉은 펠트, 컵 투척, 보관한 눈을 제외한 재투척, 12칸 점수표, 컴퓨터 대전과 한 기기 2인 대전을 구현했습니다.
- 순서 있는 다섯 눈 7,776가지의 점수와 실제 물리 투척을 사용하는 24턴 완주를 포함해 자동 검사 28개를 통과했습니다.

[실행 HTML](https://github.com/harok7054-gif/Perfect-Dice/blob/b8f6ce27391fbba53e6f29210adc7ef190896b81/dist/index.html) · [소스 ZIP](https://github.com/harok7054-gif/Perfect-Dice/archive/b8f6ce27391fbba53e6f29210adc7ef190896b81.zip)

## v1.2.0 · 투척과 그림자 · 2026-12-03

- 기본 투척 높이를 42.4~57.6 mm로, 드래그 최대 높이를 72 mm로 올렸습니다. 위로 끌 때의 감도와 공중 회전량도 높였습니다.
- 한 변은 1·2·3개일 때 각각 14.40·13.44·12.48 mm로 조정했습니다. 트레이 벽은 5.20 mm로 높였습니다.
- 주사위의 자세와 높이에 따라 방향·농도·퍼짐이 달라지는 그림자를 두 렌더러에 적용했습니다.

[실행 HTML](https://github.com/harok7054-gif/Perfect-Dice/blob/3a38e771cb203922cb9c80137a6b8ea3d63edf2f/dist/index.html) · [소스 ZIP](https://github.com/harok7054-gif/Perfect-Dice/archive/3a38e771cb203922cb9c80137a6b8ea3d63edf2f.zip)

## v1.1.0 · 전체 화면과 트레이 충돌 · 2026-12-03

- 전체 화면 전환, 모바일 터치 조작과 화면 배치를 개선했습니다.
- 기본 개수를 1개로, 결과 강조를 2초로 바꾸고 몸체색별로 주사위 눈과 테두리의 대비를 높였습니다.
- 트레이 벽 충돌을 수정하고 실제로 밖에 떨어지면 해당 회차를 무효로 처리해 재투척을 안내하도록 했습니다.

[실행 HTML](https://github.com/harok7054-gif/Perfect-Dice/blob/016e02422fa2cfa1b1c61afb333e3be589f508e6/dist/index.html) · [소스 ZIP](https://github.com/harok7054-gif/Perfect-Dice/archive/016e02422fa2cfa1b1c61afb333e3be589f508e6.zip)

## v1.0.0 · 다이스 스튜디오 · 2026-12-03

- 단일 HTML에서 실행되는 3D 주사위 앱을 제작했습니다. 주사위 재질 4종, 몸체색 5종, 모서리 3종, 바닥 5종, 주사위 1~3개를 조합할 수 있습니다.
- 클릭·드래그 투척, 충돌음과 피아노 배경음악, 카메라 회전·줌, 다중 주사위 합계를 추가했습니다.
- 같은 버전의 후속 커밋에서 모바일 조작과 트레이 조명을 다듬고 오프라인 재실행을 검증했습니다. [최초 앱 커밋](https://github.com/harok7054-gif/Perfect-Dice/commit/9058bb80bb838121b04889826567abfc09022100)

[실행 HTML](https://github.com/harok7054-gif/Perfect-Dice/blob/35d5fe2fc97ae1823f03fb9c48aec86c35e0d5c2/dist/index.html) · [소스 ZIP](https://github.com/harok7054-gif/Perfect-Dice/archive/35d5fe2fc97ae1823f03fb9c48aec86c35e0d5c2.zip)
