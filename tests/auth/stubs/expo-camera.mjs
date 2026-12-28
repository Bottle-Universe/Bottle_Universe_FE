// expo-camera 테스트 스텁 — CameraView ref(takePictureAsync / getAvailableLensesAsync)와 권한 훅 제공.
import React from 'react';

export const takePictureCalls = [];
export const permissionCalls = []; // 권한을 물은 횟수
let permissionResult = { granted: true };
let takePictureImpl = async () => ({
  uri: 'file:///cache/camera/raw-capture.jpg',
  width: 3024,
  height: 4032,
  format: 'jpg',
});

export function __setPermission(res) {
  permissionResult = res;
}

export function __setTakePicture(fn) {
  takePictureImpl = fn;
}

export function __reset() {
  takePictureCalls.length = 0;
  permissionCalls.length = 0;
  permissionResult = { granted: true };
  takePictureImpl = async () => ({
    uri: 'file:///cache/camera/raw-capture.jpg',
    width: 3024,
    height: 4032,
    format: 'jpg',
  });
}

export function useCameraPermissions() {
  return [permissionResult, async () => { permissionCalls.push(permissionResult); return permissionResult; }];
}

export const CameraView = React.forwardRef(function CameraView(props, ref) {
  React.useImperativeHandle(ref, () => ({
    takePictureAsync: async (opts) => {
      takePictureCalls.push(opts ?? {});
      return takePictureImpl(opts);
    },
    getAvailableLensesAsync: async () => [],
  }));
  return React.createElement('div', { 'data-testid': 'camera-view' });
});
