@extends('layouts.app')

@section('title', 'Reportes')

@push('styles')
    <link rel="stylesheet" href="{{ asset('css/reportes.css') }}">
@endpush

@section('content')
<div id="reportes-app"></div>
@endsection

@push('scripts')
    <script src="https://unpkg.com/vue@3/dist/vue.global.prod.js"></script>
    <script src="{{ asset('js/utils.js') }}"></script>
    <script src="{{ asset('js/reportes.js') }}"></script>
@endpush
