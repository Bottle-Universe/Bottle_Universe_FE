# 번호로 컨텍스트를 찾아 주는 함수는 공개되어 있지 않아 이름으로 부른다 (Film.kt)
-keepclassmembers class expo.modules.gl.GLModule {
  *** getContextWithId(int);
}
